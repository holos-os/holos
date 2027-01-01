// Package transport turns HTTP requests into calls on the domain.
package transport

import (
	"context"
	"fmt"
	"io/fs"
	"net/http"
	"net/url"
	"sync/atomic"
	"time"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/transport/web"
)

// RPCPrefix is where the Connect API lives. The Vite proxy and the web app's
// transport use the same path.
const RPCPrefix = "/api"

// NewHandler routes everything on the public listener. /api, /auth, /healthz
// and /readyz are reserved, and every other path belongs to the web app.
func NewHandler(instanceURL *url.URL, server *connect.Server, login *LoginHandler, assets fs.FS, ping func(context.Context) error, log *zap.Logger) (http.Handler, error) {
	rpc := http.NewServeMux()
	// Without compressors, the size of a response cannot hint at secrets in it.
	connecthttp.Mount(rpc, server, connecthttp.WithCompressors())

	mux := http.NewServeMux()
	mux.Handle(RPCPrefix+"/", noStore(http.StripPrefix(RPCPrefix, rpc)))
	mux.Handle("/auth/", noStore(login.routes()))
	mux.HandleFunc("GET /healthz", alive)
	mux.Handle("GET /readyz", readiness(ping, log))
	mux.Handle("/", web.Handler(assets))

	csrf := http.NewCrossOriginProtection()
	// Without this, a proxy that rewrites Host would break browsers that do not
	// send Sec-Fetch-Site.
	if err := csrf.AddTrustedOrigin(instanceURL.String()); err != nil {
		return nil, fmt.Errorf("trust the instance URL: %w", err)
	}
	return securityHeaders(csrf.Handler(mux)), nil
}

// Gate answers the public listener while the server starts. Only /healthz works
// until Open, so nothing touches the database before it is migrated.
type Gate struct{ open atomic.Pointer[http.Handler] }

// Open passes every request to next from now on.
func (g *Gate) Open(next http.Handler) { g.open.Store(&next) }

func (g *Gate) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if next := g.open.Load(); next != nil {
		(*next).ServeHTTP(w, r)
		return
	}
	starting.ServeHTTP(w, r)
}

var starting = func() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", alive)
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "Holos is starting. Try again shortly.", http.StatusServiceUnavailable)
	})
	return securityHeaders(noStore(mux))
}()

func alive(w http.ResponseWriter, _ *http.Request) { fmt.Fprintln(w, "ok") }

// readiness needs to check only the database, because Gate answers until
// migrations have finished.
func readiness(ping func(context.Context) error, log *zap.Logger) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := ping(ctx); err != nil {
			log.Warn("not ready", zap.Error(err))
			http.Error(w, "unavailable", http.StatusServiceUnavailable)
			return
		}
		fmt.Fprintln(w, "ok")
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// Inline styles are allowed because the UI libraries position menus and lock
// scrolling with them. Scripts get no such exception.
const contentSecurityPolicy = "default-src 'none'; " +
	"script-src 'self'; " +
	"style-src 'self' 'unsafe-inline'; " +
	"img-src 'self' data: blob:; " +
	"font-src 'self'; " +
	"connect-src 'self'; " +
	"manifest-src 'self'; " +
	"form-action 'self'; " +
	"base-uri 'none'; " +
	"frame-ancestors 'none'"

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentSecurityPolicy)
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		h.Set("Cross-Origin-Resource-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), geolocation=(), microphone=()")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		next.ServeHTTP(w, r)
	})
}
