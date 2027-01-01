package oidc_test

import (
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"go.uber.org/zap"
	"go.uber.org/zap/zaptest/observer"
	"golang.org/x/oauth2"

	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/oidc"
	"github.com/holos-os/holos/backend/internal/oidc/oidctest"
)

var olive = oidctest.Person{Subject: "olive", Name: "Olive Owner", Email: "olive@example.com"}

func setUp(t *testing.T) (*oidc.Provider, *oidctest.Provider, *observer.ObservedLogs) {
	t.Helper()
	remote := oidctest.New(t, time.Now)
	core, logs := observer.New(zap.DebugLevel)
	return oidc.New(config.OIDC{
		IssuerURL:    remote.URL,
		ClientID:     oidctest.ClientID,
		ClientSecret: oidctest.ClientSecret,
		Scopes:       []string{"openid"},
	}, "https://holos.example.com/auth/callback", time.Now, zap.New(core)), remote, logs
}

func signIn(t *testing.T, p *oidc.Provider, remote *oidctest.Provider) (auth.Identity, error) {
	t.Helper()
	verifier := oauth2.GenerateVerifier()
	address, err := p.AuthorizationURL(t.Context(), "state", "nonce", verifier)
	if err != nil {
		t.Fatal(err)
	}
	callback, err := url.Parse(remote.SignIn(address, olive))
	if err != nil {
		t.Fatal(err)
	}
	return p.Exchange(t.Context(), callback.Query().Get("code"), "nonce", verifier)
}

// The test provider answers with more than a megabyte when it is down.
func TestOutagesLogLittle(t *testing.T) {
	check := func(t *testing.T, message string) {
		t.Helper()
		if len(message) > 500 || !strings.Contains(message, "503") {
			t.Errorf("%d bytes: %.500s", len(message), message)
		}
	}
	t.Run("discovery", func(t *testing.T) {
		p, remote, _ := setUp(t)
		remote.SetDown(true)
		_, err := p.AuthorizationURL(t.Context(), "state", "nonce", "verifier")
		if !errors.Is(err, auth.ErrProviderUnavailable) {
			t.Fatalf("got %.500v", err)
		}
		check(t, err.Error())
	})
	t.Run("keys", func(t *testing.T) {
		p, remote, _ := setUp(t)
		remote.SetPathDown("/keys")
		_, err := signIn(t, p, remote)
		if err == nil {
			t.Fatal("signed in without keys")
		}
		check(t, err.Error())
	})
	t.Run("userinfo", func(t *testing.T) {
		p, remote, logs := setUp(t)
		remote.SetProfileOnlyInUserInfo()
		remote.SetPathDown("/userinfo")
		if _, err := signIn(t, p, remote); err != nil {
			t.Fatal(err)
		}
		if logs.Len() != 1 {
			t.Fatalf("%d log entries", logs.Len())
		}
		logged, _ := logs.All()[0].ContextMap()["error"].(string)
		check(t, logged)
	})
}

func TestProfileOfSomebodyElseIsIgnored(t *testing.T) {
	p, remote, _ := setUp(t)
	remote.SetProfileOnlyInUserInfo()
	want := auth.Identity{Issuer: remote.URL, Subject: olive.Subject, Name: olive.Name, Email: olive.Email}
	if got, err := signIn(t, p, remote); err != nil || got != want {
		t.Fatalf("got %+v, %v", got, err)
	}
	remote.SetUserInfoSubject("sam")
	want.Name, want.Email = "", ""
	if got, err := signIn(t, p, remote); err != nil || got != want {
		t.Errorf("got %+v, %v", got, err)
	}
}

// The OAuth library tries the header first and then remembers what worked.
func TestClientAuthenticationIsLearnedOnce(t *testing.T) {
	p, remote, _ := setUp(t)
	remote.SetSecretInBody()
	for range 3 {
		if _, err := signIn(t, p, remote); err != nil {
			t.Fatal(err)
		}
	}
	if n := remote.RefusedSecrets(); n != 1 {
		t.Errorf("%d token requests were refused", n)
	}
}
