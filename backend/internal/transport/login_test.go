package transport_test

import (
	"fmt"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"connectrpc.com/connect/v2"
	"go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/transport"
)

func TestSpansHideTheQuery(t *testing.T) {
	spans := tracetest.NewSpanRecorder()
	login := transport.NewLoginHandler(nil, nil, trace.NewTracerProvider(trace.WithSpanProcessor(spans)), zap.NewNop())
	h, err := transport.NewHandler(&url.URL{Scheme: "https", Host: "holos.example.com"}, connect.NewServer(), login, nil, nil, zap.NewNop())
	if err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/auth/callback?state=hunter2&code=hunter2", nil))
	if got := w.Header().Get("Location"); got != "/login?error=expired" {
		t.Errorf("led to %s", got)
	}

	ended := spans.Ended()
	if len(ended) != 1 || ended[0].Name() != "GET /auth/callback" {
		t.Fatalf("got spans %v", ended)
	}
	if attributes := fmt.Sprint(ended[0].Attributes(), ended[0].Events()); !strings.Contains(attributes, "expired") || strings.Contains(attributes, "hunter2") {
		t.Errorf("unexpected attributes: %s", attributes)
	}
}
