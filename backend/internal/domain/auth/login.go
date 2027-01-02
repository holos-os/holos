package auth

import (
	"context"
	"net/url"
	"path"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	// AttemptLifetime is how long a person has to sign in at the provider.
	AttemptLifetime = 10 * time.Minute

	defaultReturnPath   = "/"
	maxReturnPathLength = 512
)

// Login is a sign-in that is about to start.
type Login struct {
	// State comes back from the provider. The same browser must also keep it, so
	// that nobody can finish a sign-in that somebody else started.
	State       string
	RedirectURL string
}

// BeginLogin starts a sign-in for a registered user. Afterwards they continue at
// returnPath, or at the start page if it is not a safe path within the app.
func (s *Service) BeginLogin(ctx context.Context, returnPath string) (Login, error) {
	return s.begin(ctx, safeReturnPath(returnPath), false)
}

// BeginBootstrap starts a sign-in that may create the first user. The caller
// must have checked the bootstrap token.
func (s *Service) BeginBootstrap(ctx context.Context) (Login, error) {
	return s.begin(ctx, defaultReturnPath, true)
}

func (s *Service) begin(ctx context.Context, returnPath string, bootstrap bool) (Login, error) {
	now := s.now()
	state := randomToken(32)
	attempt := Attempt{
		StateHash:           hash(state),
		Nonce:               randomToken(32),
		PKCEVerifier:        randomToken(32),
		ReturnPath:          returnPath,
		BootstrapAuthorized: bootstrap,
		CreatedAt:           now,
		ExpiresAt:           now.Add(AttemptLifetime),
	}
	redirectURL, err := s.provider.AuthorizationURL(ctx, state, attempt.Nonce, attempt.PKCEVerifier)
	if err != nil {
		return Login{}, err
	}
	if err := s.repo.CreateAttempt(ctx, attempt); err != nil {
		return Login{}, err
	}
	return Login{State: state, RedirectURL: redirectURL}, nil
}

// Callback is what the browser brings back from the provider.
type Callback struct {
	State string
	// Code is empty if the provider did not sign the person in.
	Code   string
	Client Client
	// PreviousToken is the browser's old session token, if it has one.
	PreviousToken string
}

// SignedIn is the result of a successful sign-in.
type SignedIn struct {
	SessionToken string
	ReturnPath   string
}

// CompleteLogin finishes a sign-in and starts a session. The caller must have
// checked that the browser is the one that began it. Every attempt works once,
// whatever its outcome.
func (s *Service) CompleteLogin(ctx context.Context, callback Callback) (SignedIn, error) {
	attempt, err := s.repo.ConsumeAttempt(ctx, hash(callback.State), s.now())
	if err != nil {
		return SignedIn{}, err
	}
	if callback.Code == "" {
		return SignedIn{}, ErrLoginRefused
	}
	identity, err := s.provider.Exchange(ctx, callback.Code, attempt.Nonce, attempt.PKCEVerifier)
	if err != nil {
		return SignedIn{}, err
	}

	now := s.now()
	token := randomToken(sessionTokenBytes)
	err = s.repo.SignIn(ctx, identity, attempt.BootstrapAuthorized, NewSession{
		TokenHash: hash(token),
		Client:    callback.Client,
		CreatedAt: now,
		ExpiresAt: now.Add(SessionLifetime),
		Replaces:  hash(callback.PreviousToken),
	})
	if err != nil {
		return SignedIn{}, err
	}
	return SignedIn{SessionToken: token, ReturnPath: attempt.ReturnPath}, nil
}

// DeleteExpiredAttempts removes sign-ins that can no longer be completed.
func (s *Service) DeleteExpiredAttempts(ctx context.Context) (int64, error) {
	return s.repo.DeleteExpiredAttempts(ctx, s.now())
}

// safeReturnPath returns raw if a browser would stay within the web app when it
// follows it, and the start page otherwise. Browsers read a backslash as a slash
// and drop control characters, so "/\evil.example" would leave the site. Text
// that is not UTF-8 cannot be stored.
func safeReturnPath(raw string) string {
	unsafe := func(c rune) bool { return c == '\\' || c < ' ' || c == 0x7f }
	u, err := url.Parse(raw)
	if err != nil || len(raw) > maxReturnPathLength || !utf8.ValidString(raw) || strings.ContainsFunc(raw, unsafe) ||
		!strings.HasPrefix(raw, "/") || u.Scheme != "" || u.Host != "" {
		return defaultReturnPath
	}
	if strings.HasPrefix(raw, "//") || inServerRoutes(path.Clean(u.Path)) {
		return defaultReturnPath
	}
	return raw
}

// inServerRoutes reports whether the server answers a path itself. Returning to
// /auth/login, for example, would never end.
func inServerRoutes(cleaned string) bool {
	return strings.HasPrefix(cleaned+"/", "/auth/") || strings.HasPrefix(cleaned+"/", "/api/")
}
