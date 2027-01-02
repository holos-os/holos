// Package cookies defines every cookie that Holos sets. The __Host- prefix makes
// browsers reject them unless they are secure and belong to this exact host.
package cookies

import (
	"crypto/subtle"
	"net/http"
	"time"

	"github.com/holos-os/holos/backend/internal/domain/auth"
)

const (
	// Session holds the session token.
	Session = "__Host-holos_session"
	// Login holds the OAuth state while its browser is at the identity provider.
	Login = "__Host-holos_login"
)

// expired makes the browser delete a cookie.
const expired = -time.Second

// SetSession lasts as long as the session can. The server ends idle ones sooner.
func SetSession(token string) *http.Cookie { return set(Session, token, auth.SessionLifetime) }

func ClearSession() *http.Cookie { return set(Session, "", expired) }

func SetLogin(state string) *http.Cookie { return set(Login, state, auth.AttemptLifetime) }

func ClearLogin() *http.Cookie { return set(Login, "", expired) }

// SessionToken returns an empty string if there is no session cookie.
func SessionToken(r *http.Request) string { return value(r, Session) }

// BeganLogin reports whether the sign-in with this state started in the browser
// that sent r.
func BeganLogin(r *http.Request, state string) bool {
	return state != "" && subtle.ConstantTimeCompare([]byte(value(r, Login)), []byte(state)) == 1
}

func value(r *http.Request, name string) string {
	cookie, err := r.Cookie(name)
	if err != nil {
		return ""
	}
	return cookie.Value
}

func set(name, value string, lifetime time.Duration) *http.Cookie {
	return &http.Cookie{
		Name:     name,
		Value:    value,
		Path:     "/",
		MaxAge:   int(lifetime.Seconds()),
		Secure:   true,
		HttpOnly: true,
		SameSite: http.SameSiteLaxMode,
	}
}
