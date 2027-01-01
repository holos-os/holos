package transport

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/netip"
	"net/url"
	"strings"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/codes"
	"go.opentelemetry.io/otel/trace"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/fault"
	"github.com/holos-os/holos/backend/internal/transport/cookies"
)

// CallbackPath is where the identity provider sends browsers back to.
const CallbackPath = "/auth/callback"

// loginErrorCodes are the values of the error parameter on /login. The web app
// has a message for each, so they must not change. Every other failure is
// loginFailed.
var loginErrorCodes = map[error]string{
	auth.ErrNotRegistered:       "not_registered",
	auth.ErrAttemptExpired:      "expired",
	auth.ErrProviderUnavailable: "provider_unavailable",
	auth.ErrSetupClosed:         "setup_closed",
}

const loginFailed = "failed"

const (
	maxUserAgentLength = 512
	// maxProviderErrorLength is far more than any error code of OAuth needs.
	maxProviderErrorLength = 100
)

// LoginHandler serves the redirects to and from the identity provider.
type LoginHandler struct {
	auth           *auth.Service
	trustedProxies []netip.Prefix
	tracer         trace.Tracer
	log            *zap.Logger
}

func NewLoginHandler(service *auth.Service, trustedProxies []netip.Prefix, tracers trace.TracerProvider, log *zap.Logger) *LoginHandler {
	return &LoginHandler{
		auth:           service,
		trustedProxies: trustedProxies,
		tracer:         tracers.Tracer("github.com/holos-os/holos/backend/internal/transport"),
		log:            log,
	}
}

func (h *LoginHandler) routes() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /auth/login", h.redirect("/auth/login", h.login))
	mux.Handle("GET "+CallbackPath, h.redirect(CallbackPath, h.callback))
	return mux
}

// redirect sends the browser where next says, or to the login page with an error
// code. It is traced by hand because otelhttp records query strings, and the
// callback's holds the state and the authorisation code.
func (h *LoginHandler) redirect(route string, next func(http.ResponseWriter, *http.Request) (string, error)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, span := h.tracer.Start(r.Context(), "GET "+route, trace.WithSpanKind(trace.SpanKindServer), trace.WithAttributes(
			attribute.String("http.request.method", "GET"),
			attribute.String("http.route", route),
			attribute.Int("http.response.status_code", http.StatusSeeOther),
		))
		defer span.End()

		location, err := next(w, r.WithContext(ctx))
		if err != nil {
			code := h.report(ctx, route, err)
			location = "/login?error=" + url.QueryEscape(code)
		}
		http.Redirect(w, r, location, http.StatusSeeOther)
	})
}

// report logs a failure and returns the code that stands for it.
func (h *LoginHandler) report(ctx context.Context, route string, err error) string {
	code := loginFailed
	for target, c := range loginErrorCodes {
		if errors.Is(err, target) {
			code = c
		}
	}
	span := trace.SpanFromContext(ctx)
	span.SetAttributes(attribute.String("holos.login.error", code))
	fields := []zap.Field{
		zap.String("route", route),
		zap.String("code", code),
		zap.Stringer("trace_id", span.SpanContext().TraceID()),
		zap.Error(err),
	}
	if f, ok := errors.AsType[*fault.Error](err); ok && f.Kind != fault.Unavailable {
		h.log.Info("sign-in refused", fields...)
		return code
	}
	span.SetStatus(codes.Error, code)
	h.log.Error("sign-in failed", fields...)
	return code
}

// login starts a sign-in. The optional return_to parameter is the path to
// continue at afterwards.
func (h *LoginHandler) login(w http.ResponseWriter, r *http.Request) (string, error) {
	login, err := h.auth.BeginLogin(r.Context(), r.URL.Query().Get("return_to"))
	if err != nil {
		return "", err
	}
	http.SetCookie(w, cookies.SetLogin(login.State))
	return login.RedirectURL, nil
}

func (h *LoginHandler) callback(w http.ResponseWriter, r *http.Request) (string, error) {
	query := r.URL.Query()
	state, code, providerError := query.Get("state"), query.Get("code"), query.Get("error")
	if !cookies.BeganLogin(r, state) {
		// The cookie stays, because it may belong to a sign-in in another tab.
		return "", fmt.Errorf("%w: another browser or sign-in began it", auth.ErrAttemptExpired)
	}
	http.SetCookie(w, cookies.ClearLogin())
	if providerError != "" {
		code = ""
	}
	signedIn, err := h.auth.CompleteLogin(r.Context(), auth.Callback{
		State:         state,
		Code:          code,
		Client:        auth.Client{UserAgent: userAgent(r), IP: clientIP(r, h.trustedProxies)},
		PreviousToken: cookies.SessionToken(r),
	})
	if err != nil {
		if providerError != "" {
			err = fmt.Errorf("%w: %q", err, shortened(providerError))
		}
		return "", err
	}
	http.SetCookie(w, cookies.SetSession(signedIn.SessionToken))
	return signedIn.ReturnPath, nil
}

// shortened makes the provider's error fit to log, because anybody can put
// anything in the address.
func shortened(providerError string) string {
	if len(providerError) <= maxProviderErrorLength {
		return providerError
	}
	return strings.ToValidUTF8(providerError[:maxProviderErrorLength], "") + "…"
}

// userAgent returns the header in a form that the database accepts.
func userAgent(r *http.Request) string {
	ua := r.UserAgent()
	return strings.ToValidUTF8(ua[:min(len(ua), maxUserAgentLength)], "")
}
