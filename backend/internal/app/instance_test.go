package app_test

import (
	"context"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.uber.org/fx"

	appv1 "github.com/holos-os/holos/backend/gen/holos/app/v1"
	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
	"github.com/holos-os/holos/backend/gen/holos/setup/v1/setupv1connect"
	"github.com/holos-os/holos/backend/internal/app"
	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/oidc/oidctest"
	"github.com/holos-os/holos/backend/internal/pgdb/pgtest"
)

const bootstrapToken = "a-bootstrap-token-that-is-long-enough"

var (
	olive = oidctest.Person{Subject: "olive", Name: "Olive Owner", Email: "olive@example.com"}
	sam   = oidctest.Person{Subject: "sam", Name: "Sam Stranger", Email: "sam@example.com"}
)

// instance is the whole server, wired as in production, with a database and an
// identity provider of its own and a clock that only the test moves.
type instance struct {
	cfg      config.Config
	url      string
	pool     *pgxpool.Pool
	provider *oidctest.Provider
	clock    *fakeClock
	logs     *logBuffer
	server   *httptest.Server
}

func newInstance(t *testing.T) *instance {
	t.Helper()
	i := &instance{
		pool:  pgtest.New(t),
		clock: &fakeClock{now: time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)},
		logs:  &logBuffer{},
	}
	i.provider = oidctest.New(t, i.clock.Now)

	// Browsers need the URL before the handler exists. TLS makes them accept
	// secure cookies.
	var handler http.Handler
	i.server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handler.ServeHTTP(w, r) }))
	t.Cleanup(i.server.Close)
	i.url = i.server.URL
	instanceURL, err := url.Parse(i.url)
	if err != nil {
		t.Fatal(err)
	}

	i.cfg = config.Config{
		InstanceURL:    instanceURL,
		HTTPAddr:       "127.0.0.1:0",
		TrustedProxies: []netip.Prefix{netip.MustParsePrefix("127.0.0.0/8")},
		DatabaseURL:    config.Secret(i.pool.Config().ConnString()),
		BootstrapToken: bootstrapToken,
		OIDC: config.OIDC{
			IssuerURL:    i.provider.URL,
			ClientID:     oidctest.ClientID,
			ClientSecret: oidctest.ClientSecret,
			Scopes:       []string{"openid", "profile", "email"},
		},
	}
	server := fx.New(app.Options(i.cfg, jsonLogger(i.logs)), fx.Replace(clock.Clock(i.clock.Now)), fx.Populate(&handler))
	if err := server.Start(t.Context()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := server.Stop(context.Background()); err != nil { // t.Context has ended by now.
			t.Error(err)
		}
	})
	return i
}

// bootstrap creates the first user and returns their signed-in browser.
func (i *instance) bootstrap(t *testing.T, person oidctest.Person) *browser {
	t.Helper()
	b := i.newBrowser(t)
	if got := b.visit(t, i.provider.SignIn(b.beginSetup(t), person)); got != "/" {
		t.Fatalf("bootstrap led to %s", got)
	}
	return b
}

// browser keeps cookies and does not follow redirects.
type browser struct {
	instance *instance
	http     *http.Client
	rpc      *connect.Client
}

func (i *instance) newBrowser(t *testing.T) *browser {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{
		Transport:     i.server.Client().Transport,
		Jar:           jar,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return &browser{instance: i, http: client, rpc: connect.NewClient(connecthttp.NewTransport(client, i.url+"/api"))}
}

// visit opens a URL or a path and returns where it redirects to.
func (b *browser) visit(t *testing.T, address string, headers ...string) string {
	t.Helper()
	if strings.HasPrefix(address, "/") {
		address = b.instance.url + address
	}
	r, err := http.NewRequestWithContext(t.Context(), http.MethodGet, address, nil)
	if err != nil {
		t.Fatal(err)
	}
	for n := 0; n < len(headers); n += 2 {
		r.Header.Add(headers[n], headers[n+1])
	}
	res, err := b.http.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusSeeOther {
		t.Fatalf("GET %s: status %d", address, res.StatusCode)
	}
	return res.Header.Get("Location")
}

// post sends JSON as it is, checks that the response does not repeat it, and
// returns the status.
func (b *browser) post(t *testing.T, path, body string) int {
	t.Helper()
	r, err := http.NewRequestWithContext(t.Context(), http.MethodPost, b.instance.url+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("Content-Type", "application/json")
	res, err := b.http.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	answer, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(answer), "mistyped") {
		t.Errorf("the response repeats the request: %s", answer)
	}
	return res.StatusCode
}

// signIn goes through the whole flow and returns where it ends.
func (b *browser) signIn(t *testing.T, person oidctest.Person) string {
	t.Helper()
	return b.visit(t, b.instance.provider.SignIn(b.visit(t, "/auth/login"), person))
}

func (b *browser) beginSetup(t *testing.T) string {
	t.Helper()
	res, err := setupv1connect.NewSetupServiceClient(b.rpc).BeginSetup(t.Context(), &setupv1.BeginSetupRequest{BootstrapToken: bootstrapToken})
	if err != nil {
		t.Fatal(err)
	}
	return res.GetRedirectUrl()
}

func (b *browser) appState(t *testing.T) *appv1.GetAppStateResponse {
	t.Helper()
	state, err := appv1connect.NewAppServiceClient(b.rpc).GetAppState(t.Context(), &appv1.GetAppStateRequest{})
	if err != nil {
		t.Fatal(err)
	}
	return state
}

func (b *browser) signedIn(t *testing.T) bool { return b.appState(t).GetViewer() != nil }

func (b *browser) cookie(name string) string {
	u, _ := url.Parse(b.instance.url)
	for _, c := range b.http.Jar.Cookies(u) {
		if c.Name == name {
			return c.Value
		}
	}
	return ""
}

type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

type logBuffer struct {
	mu  sync.Mutex
	out strings.Builder
}

func (b *logBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.out.Write(p)
}

func (b *logBuffer) Sync() error { return nil }

func (b *logBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.out.String()
}
