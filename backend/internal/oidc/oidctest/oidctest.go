// Package oidctest is an OpenID Connect provider for tests. It checks requests
// as strictly as a real one, but signs people in without asking.
package oidctest

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/coreos/go-oidc/v3/oidc/oidctest"
	"golang.org/x/oauth2"

	"github.com/holos-os/holos/backend/internal/domain/clock"
)

const (
	ClientID     = "holos"
	ClientSecret = "client-secret-for-tests"
)

// Person is somebody with an account at the provider.
type Person struct {
	Subject string
	Name    string
	Email   string
}

type Provider struct {
	// URL is the issuer.
	URL string

	t   testing.TB
	now clock.Clock
	key *rsa.PrivateKey

	mu     sync.Mutex
	grants map[string]grant
	// refusedSecrets counts token requests without the right client secret.
	refusedSecrets int
	// Each of these makes the provider misbehave.
	down       bool
	downPath   string
	wrongNonce bool
	// userInfoSubject replaces the real subject in userinfo responses.
	userInfoSubject string
	// secretInBody makes client_secret_post the only way to authenticate.
	secretInBody bool
	// profileOnlyInUserInfo leaves the name and email out of ID tokens.
	profileOnlyInUserInfo bool
}

type grant struct {
	person      Person
	nonce       string
	challenge   string
	redirectURI string
}

// New starts a provider whose tokens are issued at the time that now gives.
func New(t testing.TB, now clock.Clock) *Provider {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	p := &Provider{t: t, now: now, key: key, grants: map[string]grant{}}
	keys := &oidctest.Server{PublicKeys: []oidctest.PublicKey{{PublicKey: key.Public(), KeyID: "key", Algorithm: oidc.RS256}}}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", p.discovery)
	mux.Handle("GET /keys", keys)
	mux.HandleFunc("POST /token", p.token)
	mux.HandleFunc("GET /userinfo", p.userInfo)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		down := p.down || p.downPath == r.URL.Path
		p.mu.Unlock()
		if down {
			http.Error(w, strings.Repeat("down ", 300_000), http.StatusServiceUnavailable)
			return
		}
		mux.ServeHTTP(w, r)
	}))
	t.Cleanup(server.Close)
	p.URL = server.URL
	return p
}

func (p *Provider) SetDown(down bool)         { p.set(func() { p.down = down }) }
func (p *Provider) SetPathDown(path string)   { p.set(func() { p.downPath = path }) }
func (p *Provider) SetWrongNonce(wrong bool)  { p.set(func() { p.wrongNonce = wrong }) }
func (p *Provider) SetProfileOnlyInUserInfo() { p.set(func() { p.profileOnlyInUserInfo = true }) }

func (p *Provider) SetUserInfoSubject(subject string) { p.set(func() { p.userInfoSubject = subject }) }
func (p *Provider) SetSecretInBody()                  { p.set(func() { p.secretInBody = true }) }
func (p *Provider) set(change func())                 { p.mu.Lock(); defer p.mu.Unlock(); change() }

func (p *Provider) RefusedSecrets() (n int) {
	p.set(func() { n = p.refusedSecrets })
	return n
}

// SignIn does what a browser and a person do at the authorization URL. It
// returns the URL that the browser goes back to.
func (p *Provider) SignIn(authorizationURL string, person Person) string {
	p.t.Helper()
	u, err := url.Parse(authorizationURL)
	if err != nil {
		p.t.Fatal(err)
	}
	q := u.Query()
	if u.Scheme+"://"+u.Host+u.Path != p.URL+"/authorize" ||
		q.Get("client_id") != ClientID || q.Get("response_type") != "code" ||
		q.Get("code_challenge_method") != "S256" || q.Get("state") == "" || q.Get("nonce") == "" {
		p.t.Fatalf("bad authorization request: %s", authorizationURL)
	}
	code := "code-" + rand.Text()
	p.set(func() {
		p.grants[code] = grant{person: person, nonce: q.Get("nonce"), challenge: q.Get("code_challenge"), redirectURI: q.Get("redirect_uri")}
	})
	return q.Get("redirect_uri") + "?" + url.Values{"code": {code}, "state": {q.Get("state")}}.Encode()
}

func (p *Provider) discovery(w http.ResponseWriter, _ *http.Request) {
	p.write(w, map[string]any{
		"issuer":                                p.URL,
		"authorization_endpoint":                p.URL + "/authorize",
		"token_endpoint":                        p.URL + "/token",
		"userinfo_endpoint":                     p.URL + "/userinfo",
		"jwks_uri":                              p.URL + "/keys",
		"id_token_signing_alg_values_supported": []string{oidc.RS256},
	})
}

func (p *Provider) token(w http.ResponseWriter, r *http.Request) {
	p.mu.Lock()
	defer p.mu.Unlock()
	g, ok := p.grants[r.FormValue("code")]
	id, secret, _ := r.BasicAuth()
	if p.secretInBody {
		id, secret = r.PostFormValue("client_id"), r.PostFormValue("client_secret")
	}
	if id != ClientID || secret != ClientSecret {
		p.refusedSecrets++
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		p.write(w, map[string]any{"error": "invalid_client"})
		return
	}
	if !ok || r.FormValue("redirect_uri") != g.redirectURI ||
		oauth2.S256ChallengeFromVerifier(r.FormValue("code_verifier")) != g.challenge {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		p.write(w, map[string]any{"error": "invalid_grant"})
		return
	}
	delete(p.grants, r.FormValue("code"))

	claims := map[string]any{
		"iss": p.URL, "aud": ClientID, "sub": g.person.Subject, "nonce": g.nonce,
		"iat": p.now().Unix(), "exp": p.now().Add(time.Hour).Unix(),
	}
	if p.wrongNonce {
		claims["nonce"] = "another sign-in"
	}
	if !p.profileOnlyInUserInfo {
		claims["name"], claims["email"] = g.person.Name, g.person.Email
	}
	payload, err := json.Marshal(claims)
	if err != nil {
		p.t.Error(err)
	}
	// Access tokens live next to the codes, so that userinfo knows the person.
	access := "access-" + rand.Text()
	p.grants[access] = g
	p.write(w, map[string]any{
		"access_token": access,
		"token_type":   "Bearer",
		"id_token":     oidctest.SignIDToken(p.key, "key", oidc.RS256, string(payload)),
	})
}

func (p *Provider) userInfo(w http.ResponseWriter, r *http.Request) {
	p.mu.Lock()
	defer p.mu.Unlock()
	g, ok := p.grants[r.Header.Get("Authorization")[len("Bearer "):]]
	if !ok {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	subject := g.person.Subject
	if p.userInfoSubject != "" {
		subject = p.userInfoSubject
	}
	p.write(w, map[string]any{"sub": subject, "name": g.person.Name, "email": g.person.Email})
}

func (p *Provider) write(w http.ResponseWriter, body map[string]any) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(body); err != nil {
		p.t.Error(err)
	}
}
