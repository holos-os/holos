package app_test

import (
	"net/http"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect/v2"

	authv1 "github.com/holos-os/holos/backend/gen/holos/auth/v1"
	"github.com/holos-os/holos/backend/gen/holos/auth/v1/authv1connect"
	preferencesv1 "github.com/holos-os/holos/backend/gen/holos/preferences/v1"
	"github.com/holos-os/holos/backend/gen/holos/preferences/v1/preferencesv1connect"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
	"github.com/holos-os/holos/backend/gen/holos/setup/v1/setupv1connect"
	"github.com/holos-os/holos/backend/internal/oidc/oidctest"
	"github.com/holos-os/holos/backend/internal/transport/cookies"
)

func (b *browser) completeStep(t *testing.T, step setupv1.SetupStep) (*setupv1.CompleteSetupStepResponse, error) {
	t.Helper()
	return setupv1connect.NewSetupServiceClient(b.rpc).CompleteSetupStep(t.Context(), &setupv1.CompleteSetupStepRequest{Step: step})
}

func (b *browser) updatePreferences(t *testing.T, changes *preferencesv1.UpdatePreferencesRequest) *preferencesv1.Preferences {
	t.Helper()
	res, err := preferencesv1connect.NewPreferencesServiceClient(b.rpc).UpdatePreferences(t.Context(), changes)
	if err != nil {
		t.Fatal(err)
	}
	return res.GetPreferences()
}

func (b *browser) logout(t *testing.T) {
	t.Helper()
	if _, err := authv1connect.NewAuthServiceClient(b.rpc).Logout(t.Context(), &authv1.LogoutRequest{}); err != nil {
		t.Fatal(err)
	}
}

// The first user sets up the instance, leaves halfway, comes back without the
// bootstrap token and finishes.
func TestSetupCanBeInterruptedAndResumed(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	if got := i.newBrowser(t).appState(t).GetSetupState(); got != setupv1.SetupState_SETUP_STATE_BOOTSTRAP_REQUIRED {
		t.Fatalf("new instance: %v", got)
	}
	first := i.bootstrap(t, olive)

	viewer := first.appState(t).GetViewer()
	if viewer.GetUser().GetName() != olive.Name || viewer.GetUser().GetEmail() != olive.Email || len(viewer.GetPermissions()) != 3 {
		t.Errorf("viewer: %v", viewer)
	}
	if got := viewer.GetSetupStep(); got != setupv1.SetupStep_SETUP_STEP_APPEARANCE {
		t.Errorf("first step: %v", got)
	}
	if got := viewer.GetPreferences(); got.GetTheme() != 0 || got.GetAccentColor() != "#7c3aed" {
		t.Errorf("before choosing anything: %v", got)
	}

	if _, err := first.completeStep(t, setupv1.SetupStep_SETUP_STEP_FINISH); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("skipping ahead: %v", err)
	}
	appearance := &preferencesv1.UpdatePreferencesRequest{Theme: new(preferencesv1.Theme_THEME_DARK), AccentColor: new("#0EA5E9")}
	if got := first.updatePreferences(t, appearance); got.GetTheme() != preferencesv1.Theme_THEME_DARK || got.GetAccentColor() != "#0ea5e9" {
		t.Errorf("appearance: %v", got)
	}
	if _, err := first.completeStep(t, setupv1.SetupStep_SETUP_STEP_APPEARANCE); err != nil {
		t.Fatal(err)
	}

	second := i.newBrowser(t)
	if got := second.signIn(t, olive); got != "/" {
		t.Fatalf("resuming led to %s", got)
	}
	state := second.appState(t)
	if state.GetSetupState() != setupv1.SetupState_SETUP_STATE_IN_PROGRESS ||
		state.GetViewer().GetSetupStep() != setupv1.SetupStep_SETUP_STEP_PREFERENCES {
		t.Errorf("resumed at %v", state)
	}

	if _, err := second.completeStep(t, setupv1.SetupStep_SETUP_STEP_PREFERENCES); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("without a country: %v", err)
	}
	// The appearance from the first step stays as it was.
	got := second.updatePreferences(t, &preferencesv1.UpdatePreferencesRequest{Country: new("GB"), TimeZone: new("Europe/London")})
	if got.GetTheme() != preferencesv1.Theme_THEME_DARK || got.GetAccentColor() != "#0ea5e9" || got.GetCountry() != "GB" {
		t.Errorf("preferences: %v", got)
	}
	for _, step := range []setupv1.SetupStep{setupv1.SetupStep_SETUP_STEP_PREFERENCES, setupv1.SetupStep_SETUP_STEP_FINISH} {
		if _, err := second.completeStep(t, step); err != nil {
			t.Fatal(err)
		}
	}
	state = second.appState(t)
	if state.GetSetupState() != setupv1.SetupState_SETUP_STATE_COMPLETE || state.GetViewer().GetSetupStep() != 0 {
		t.Errorf("finished with %v", state)
	}
}

func TestOnlyOneFirstUser(t *testing.T) {
	t.Parallel()
	i := newInstance(t)

	type contender struct {
		browser  *browser
		callback string
	}
	var contenders []contender
	for _, name := range []string{"a", "b", "c", "d", "e", "f"} {
		b := i.newBrowser(t)
		contenders = append(contenders, contender{b, i.provider.SignIn(b.beginSetup(t), oidctest.Person{Subject: name})})
	}
	results := make([]string, len(contenders))
	var wg sync.WaitGroup
	for n, c := range contenders {
		wg.Go(func() { results[n] = c.browser.visit(t, c.callback) })
	}
	wg.Wait()

	winners := 0
	for n, got := range results {
		switch got {
		case "/":
			winners++
		case "/login?error=setup_closed":
			if contenders[n].browser.signedIn(t) {
				t.Error("a loser is signed in")
			}
		default:
			t.Errorf("unexpected result %s", got)
		}
	}
	var users int
	if err := i.pool.QueryRow(t.Context(), `SELECT count(*) FROM users`).Scan(&users); err != nil {
		t.Fatal(err)
	}
	if winners != 1 || users != 1 {
		t.Errorf("%d winners and %d users", winners, users)
	}
	_, err := setupv1connect.NewSetupServiceClient(i.newBrowser(t).rpc).
		BeginSetup(t.Context(), &setupv1.BeginSetupRequest{BootstrapToken: bootstrapToken})
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("the token still works: %v", err)
	}
}

// Compressing secrets together with anything an attacker controls reveals them.
func TestOnlyAssetsAreCompressed(t *testing.T) {
	t.Parallel()
	b := newInstance(t).newBrowser(t)
	r, err := http.NewRequestWithContext(t.Context(), http.MethodPost,
		b.instance.url+"/api/holos.app.v1.AppService/GetAppState", strings.NewReader("{}"))
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Accept-Encoding", "gzip")
	res, err := b.http.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Encoding") != "" {
		t.Errorf("status %d, encoding %q", res.StatusCode, res.Header.Get("Content-Encoding"))
	}
}

func TestWrongBootstrapToken(t *testing.T) {
	t.Parallel()
	b := newInstance(t).newBrowser(t)
	_, err := setupv1connect.NewSetupServiceClient(b.rpc).
		BeginSetup(t.Context(), &setupv1.BeginSetupRequest{BootstrapToken: bootstrapToken + "x"})
	if connect.CodeOf(err) != connect.CodePermissionDenied || b.cookie(cookies.Login) != "" {
		t.Errorf("got %v", err)
	}
}

func TestUnregisteredPeopleAreRefused(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	refused := func() {
		t.Helper()
		b := i.newBrowser(t)
		if got := b.signIn(t, sam); got != "/login?error=not_registered" || b.signedIn(t) {
			t.Errorf("led to %s", got)
		}
	}
	refused() // Only the bootstrap token allows creating the first user.
	i.bootstrap(t, olive)
	refused()
}

func TestSessionsRotateAtLoginAndEndAtLogout(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	b := i.bootstrap(t, olive)
	other := i.newBrowser(t)
	other.signIn(t, olive)

	old := b.cookie(cookies.Session)
	if len(old) != 86 { // 64 bytes in base64
		t.Errorf("the token has %d characters", len(old))
	}
	b.signIn(t, olive)
	if b.cookie(cookies.Session) == old {
		t.Error("the token did not change")
	}
	thief := i.newBrowser(t)
	instanceURL, _ := url.Parse(i.url)
	thief.http.Jar.SetCookies(instanceURL, []*http.Cookie{cookies.SetSession(old)})
	if thief.signedIn(t) {
		t.Error("the old session still works")
	}

	current := cookies.SetSession(b.cookie(cookies.Session))
	b.logout(t)
	if b.signedIn(t) || b.cookie(cookies.Session) != "" {
		t.Error("still signed in after logging out")
	}
	thief.http.Jar.SetCookies(instanceURL, []*http.Cookie{current})
	if thief.signedIn(t) {
		t.Error("the session survived logging out")
	}
	b.logout(t) // Logging out without a session is fine.
	if !other.signedIn(t) {
		t.Error("another browser lost its session")
	}
}

func TestCallbackAcceptsOnlyItsOwnSignIn(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	i.bootstrap(t, olive)

	t.Run("replayed", func(t *testing.T) {
		b := i.newBrowser(t)
		state := b.visit(t, "/auth/login")
		callback := i.provider.SignIn(state, olive)
		login := cookies.SetLogin(b.cookie(cookies.Login))
		b.visit(t, callback)

		instanceURL, _ := url.Parse(i.url)
		b.http.Jar.SetCookies(instanceURL, []*http.Cookie{login})
		if got := b.visit(t, callback); got != "/login?error=expired" {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("from another browser", func(t *testing.T) {
		attacker, victim := i.newBrowser(t), i.newBrowser(t)
		callback := i.provider.SignIn(attacker.visit(t, "/auth/login"), olive)
		if got := victim.visit(t, callback); got != "/login?error=expired" || victim.signedIn(t) {
			t.Errorf("without a cookie: led to %s", got)
		}
		victim.visit(t, "/auth/login")
		if got := victim.visit(t, callback); got != "/login?error=expired" || victim.signedIn(t) {
			t.Errorf("with a cookie of its own: led to %s", got)
		}
	})
	t.Run("without a state", func(t *testing.T) {
		if got := i.newBrowser(t).visit(t, "/auth/callback?code=x"); got != "/login?error=expired" {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("too late", func(t *testing.T) {
		b := i.newBrowser(t)
		callback := i.provider.SignIn(b.visit(t, "/auth/login"), olive)
		i.clock.Advance(10 * time.Minute)
		if got := b.visit(t, callback); got != "/login?error=expired" {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("just in time", func(t *testing.T) {
		b := i.newBrowser(t)
		callback := i.provider.SignIn(b.visit(t, "/auth/login"), olive)
		i.clock.Advance(10*time.Minute - time.Second)
		if got := b.visit(t, callback); got != "/" {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("wrong nonce", func(t *testing.T) {
		i.provider.SetWrongNonce(true)
		defer i.provider.SetWrongNonce(false)
		b := i.newBrowser(t)
		if got := b.signIn(t, olive); got != "/login?error=failed" || b.signedIn(t) {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("wrong code", func(t *testing.T) {
		b := i.newBrowser(t)
		authorization, _ := url.Parse(b.visit(t, "/auth/login"))
		if got := b.visit(t, "/auth/callback?code=x&state="+authorization.Query().Get("state")); got != "/login?error=failed" {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("cancelled", func(t *testing.T) {
		b := i.newBrowser(t)
		authorization, _ := url.Parse(b.visit(t, "/auth/login"))
		if got := b.visit(t, "/auth/callback?error=access_denied&state="+authorization.Query().Get("state")); got != "/login?error=failed" {
			t.Errorf("led to %s", got)
		}
	})
	t.Run("endless error", func(t *testing.T) {
		b := i.newBrowser(t)
		authorization, _ := url.Parse(b.visit(t, "/auth/login"))
		b.visit(t, "/auth/callback?error="+strings.Repeat("x", 5000)+"&state="+authorization.Query().Get("state"))
		if logs := i.logs.String(); !strings.Contains(logs, "xxx…") || strings.Contains(logs, strings.Repeat("x", 101)) {
			t.Error("the log does not have the start of the error, or has too much of it")
		}
	})
}

func TestProviderOutage(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	i.provider.SetDown(true)
	b := i.newBrowser(t)
	if got := b.visit(t, "/auth/login"); got != "/login?error=provider_unavailable" {
		t.Errorf("led to %s", got)
	}
	_, err := setupv1connect.NewSetupServiceClient(b.rpc).
		BeginSetup(t.Context(), &setupv1.BeginSetupRequest{BootstrapToken: bootstrapToken})
	if connect.CodeOf(err) != connect.CodeUnavailable {
		t.Errorf("begin setup: %v", err)
	}

	i.provider.SetDown(false)
	i.bootstrap(t, olive)

	callback := i.provider.SignIn(b.visit(t, "/auth/login"), olive)
	i.provider.SetDown(true)
	if got := b.visit(t, callback); got != "/login?error=provider_unavailable" {
		t.Errorf("led to %s", got)
	}
}

func TestReturnPath(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	b := i.bootstrap(t, olive)
	for returnTo, want := range map[string]string{
		"/people?tag=family": "/people?tag=family",
		"//evil.example":     "/",
		"/people?x=\xff":     "/",
	} {
		login := b.visit(t, "/auth/login?return_to="+url.QueryEscape(returnTo))
		if got := b.visit(t, i.provider.SignIn(login, olive)); got != want {
			t.Errorf("%s led to %s", returnTo, got)
		}
	}
}

func TestProfileIsRefreshedAtLogin(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	i.provider.SetProfileOnlyInUserInfo()
	b := i.bootstrap(t, olive)
	if got := b.appState(t).GetViewer().GetUser(); got.GetName() != olive.Name || got.GetEmail() != olive.Email {
		t.Errorf("from userinfo: %v", got)
	}
	// A provider that stops sharing the email does not erase it.
	b.signIn(t, oidctest.Person{Subject: olive.Subject, Name: "Olive Newname"})
	if got := b.appState(t).GetViewer().GetUser(); got.GetName() != "Olive Newname" || got.GetEmail() != olive.Email {
		t.Errorf("after renaming: %v", got)
	}
}

func TestSessionRecordsTheClient(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	i.bootstrap(t, olive)
	b := i.newBrowser(t)
	// The test server is a trusted proxy, and the leftmost address is a lie.
	b.visit(t, i.provider.SignIn(b.visit(t, "/auth/login"), olive),
		"X-Forwarded-For", "1.1.1.1, 203.0.113.7", "User-Agent", "Browser \xff"+strings.Repeat("x", 600))

	var ip, userAgent string
	if err := i.pool.QueryRow(t.Context(),
		`SELECT host(ip_address), user_agent FROM sessions WHERE host(ip_address) <> '127.0.0.1'`).Scan(&ip, &userAgent); err != nil {
		t.Fatal(err)
	}
	if ip != "203.0.113.7" || !strings.HasPrefix(userAgent, "Browser xxx") || len(userAgent) > 512 {
		t.Errorf("recorded %s, %s", ip, userAgent)
	}
}

func TestSecretsStayOutOfLogsAndTheDatabase(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	b := i.newBrowser(t)
	_, err := setupv1connect.NewSetupServiceClient(b.rpc).
		BeginSetup(t.Context(), &setupv1.BeginSetupRequest{BootstrapToken: "a-wrong-guess"})
	if err == nil || strings.Contains(err.Error(), bootstrapToken) {
		t.Errorf("got %v", err)
	}

	if got := b.post(t, "/api/holos.setup.v1.SetupService/BeginSetup", `{"bootstrapToken": mistyped-guess}`); got != 400 {
		t.Errorf("malformed JSON: status %d", got)
	}

	callback, _ := url.Parse(i.provider.SignIn(b.beginSetup(t), olive))
	b.visit(t, callback.String())
	b.visit(t, callback.String()) // Fails, and failures are what gets logged.
	i.provider.SetWrongNonce(true)
	b.signIn(t, olive)
	session := b.cookie(cookies.Session)

	logs := i.logs.String()
	if !strings.Contains(logs, "sign-in refused") || !strings.Contains(logs, "wrong nonce") ||
		!strings.Contains(logs, "The request could not be read.") {
		t.Fatalf("the failures are missing from the logs:\n%s", logs)
	}
	for name, secret := range map[string]string{
		"bootstrap token": bootstrapToken,
		"wrong guess":     "a-wrong-guess",
		"malformed guess": "mistyped",
		"client secret":   oidctest.ClientSecret,
		"session token":   session,
		"state":           callback.Query().Get("state"),
		"code":            callback.Query().Get("code"),
	} {
		if secret == "" || strings.Contains(logs, secret) {
			t.Errorf("the %s (%q) is in the logs", name, secret)
		}
	}
	var stored string
	if err := i.pool.QueryRow(t.Context(), `SELECT string_agg(s::text, '') FROM sessions s`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, session) {
		t.Error("the session token is in the database")
	}
}
