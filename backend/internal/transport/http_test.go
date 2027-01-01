package transport_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/fstest"

	"connectrpc.com/connect/v2"
	"go.opentelemetry.io/otel/trace/noop"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	"github.com/holos-os/holos/backend/internal/transport"
)

const rpcPath = "/api/holos.app.v1.AppService/GetAppState"

func newHandler(t *testing.T, ping func(context.Context) error) http.Handler {
	t.Helper()
	server := connect.NewServer()
	appv1connect.RegisterAppServiceHandler(server, appv1connect.UnimplementedAppServiceHandler{})
	assets := fstest.MapFS{
		"index.html":         {Data: []byte("<!doctype html>app")},
		"favicon.svg":        {Data: []byte("<svg/>")},
		"assets/main-abc.js": {Data: []byte("js")},
		".gitkeep":           {},
	}
	login := transport.NewLoginHandler(nil, nil, noop.NewTracerProvider(), zap.NewNop())
	h, err := transport.NewHandler(&url.URL{Scheme: "https", Host: "holos.example.com"}, server, login, assets, ping, zap.NewNop())
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func TestRoutes(t *testing.T) {
	up := func(context.Context) error { return nil }
	h := newHandler(t, up)
	for _, tt := range []struct {
		method, path string
		status       int
		body, cache  string
	}{
		{"GET", "/", 200, "app", "no-cache"},
		{"GET", "/people/42", 200, "app", "no-cache"},
		{"GET", "/favicon.svg", 200, "<svg/>", "no-cache"},
		{"GET", "/assets/main-abc.js", 200, "js", "immutable"},
		{"GET", "/assets/main-old.js", 404, "", ""},
		{"GET", "/.gitkeep", 200, "app", "no-cache"},
		{"GET", "/api/nothing", 404, "", "no-store"},
		{"GET", "/auth/nothing", 404, "", "no-store"},
		{"POST", "/", 405, "", ""},
		{"GET", "/healthz", 200, "ok", ""},
		{"GET", "/readyz", 200, "ok", ""},
	} {
		t.Run(tt.method+" "+tt.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(tt.method, tt.path, nil))
			if w.Code != tt.status || !strings.Contains(w.Body.String(), tt.body) || !strings.Contains(w.Header().Get("Cache-Control"), tt.cache) {
				t.Errorf("got %d %q, Cache-Control %q", w.Code, w.Body, w.Header().Get("Cache-Control"))
			}
			if csp := w.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "script-src 'self';") {
				t.Errorf("unexpected policy %q", csp)
			}
		})
	}
}

func TestReadinessHidesTheReason(t *testing.T) {
	h := newHandler(t, func(context.Context) error { return errors.New("db-host refused") })
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/readyz", nil))
	if w.Code != 503 || strings.Contains(w.Body.String(), "db-host") {
		t.Errorf("got %d %q", w.Code, w.Body)
	}
}

func TestCrossOriginWritesAreRefused(t *testing.T) {
	h := newHandler(t, nil)
	for _, tt := range []struct {
		name    string
		headers map[string]string
		blocked bool
	}{
		{"same origin", map[string]string{"Sec-Fetch-Site": "same-origin"}, false},
		{"cross site", map[string]string{"Sec-Fetch-Site": "cross-site"}, true},
		{"older browser, other origin", map[string]string{"Origin": "https://evil.example"}, true},
		{"older browser behind a proxy that rewrites Host", map[string]string{"Origin": "https://holos.example.com"}, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			r := httptest.NewRequest("POST", rpcPath, strings.NewReader("{}"))
			r.Host = "holos:8080"
			r.Header.Set("Content-Type", "application/json")
			for k, v := range tt.headers {
				r.Header.Set(k, v)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if blocked := w.Code == http.StatusForbidden; blocked != tt.blocked {
				t.Errorf("got status %d", w.Code)
			}
		})
	}
}
