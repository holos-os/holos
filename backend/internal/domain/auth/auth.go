// Package auth signs users in through their identity provider and decides who
// the caller of a request is.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"net/netip"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/holos-os/holos/backend/internal/domain/authz"
	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/domain/fault"
)

var (
	// ErrNoSession means the session token is unknown or has expired.
	ErrNoSession = fault.New(fault.Unauthenticated, "You are not signed in.")
	// ErrProviderUnavailable means the identity provider could not be reached or
	// is not working.
	ErrProviderUnavailable = fault.New(fault.Unavailable, "The identity provider is unavailable. Try again shortly.")
	// ErrAttemptExpired means the sign-in is unknown, too old or already used.
	ErrAttemptExpired = fault.New(fault.FailedPrecondition, "This sign-in has expired. Try again.")
	// ErrLoginRefused means the provider did not sign the person in, for example
	// because they cancelled.
	ErrLoginRefused = fault.New(fault.PermissionDenied, "The identity provider did not sign you in.")
	// ErrNotRegistered means the identity is genuine but has no account here.
	ErrNotRegistered = fault.New(fault.PermissionDenied, "This account is not registered.")
	// ErrSetupClosed means somebody else became the first user in the meantime.
	ErrSetupClosed = fault.New(fault.FailedPrecondition, "This instance already has an administrator.")
)

// Principal is the signed-in user behind a request.
type Principal struct {
	UserID    uuid.UUID
	SessionID uuid.UUID
	// Name and Email are for display. Either may be empty.
	Name            string
	Email           string
	IsInstanceAdmin bool
}

func (p Principal) Permissions() []authz.Permission { return authz.Granted(p.IsInstanceAdmin) }

func (p Principal) Can(permission authz.Permission) bool {
	return slices.Contains(p.Permissions(), permission)
}

// Identity is what the identity provider says about a person. Issuer and
// Subject identify them. The rest is for display and may be empty.
type Identity struct {
	Issuer  string
	Subject string
	Name    string
	Email   string
}

// Provider is the OpenID Connect provider. Its methods return
// ErrProviderUnavailable when trying again later could help.
type Provider interface {
	// AuthorizationURL returns where to send the browser to sign in.
	AuthorizationURL(ctx context.Context, state, nonce, pkceVerifier string) (string, error)
	// Exchange trades an authorisation code for a verified identity.
	Exchange(ctx context.Context, code, nonce, pkceVerifier string) (Identity, error)
}

// Hash is the SHA-256 of a token. Only hashes are stored, so a copy of the
// database does not let anybody sign in.
type Hash [sha256.Size]byte

func hash(token string) Hash { return sha256.Sum256([]byte(token)) }

// Attempt is a sign-in that has left for the identity provider.
type Attempt struct {
	StateHash    Hash
	Nonce        string
	PKCEVerifier string
	ReturnPath   string
	// BootstrapAuthorized allows the sign-in to create the first user.
	BootstrapAuthorized bool
	CreatedAt           time.Time
	ExpiresAt           time.Time
}

// Client describes the browser that a session belongs to.
type Client struct {
	UserAgent string
	// IP may be invalid, which means unknown.
	IP netip.Addr
}

type NewSession struct {
	TokenHash Hash
	Client    Client
	CreatedAt time.Time
	ExpiresAt time.Time
	// Replaces is the session that the same browser had before.
	Replaces Hash
}

// Session is one that is still good, with its user.
type Session struct {
	Principal    Principal
	LastActiveAt time.Time
}

type Repository interface {
	CreateAttempt(ctx context.Context, attempt Attempt) error
	// ConsumeAttempt returns an attempt once and ErrAttemptExpired afterwards.
	ConsumeAttempt(ctx context.Context, state Hash, now time.Time) (Attempt, error)
	DeleteExpiredAttempts(ctx context.Context, now time.Time) (int64, error)

	// SignIn starts a session for a registered identity. An unknown one gets
	// ErrNotRegistered. With bootstrap it becomes the first user instead, or gets
	// ErrSetupClosed if there is one already.
	SignIn(ctx context.Context, identity Identity, bootstrap bool, session NewSession) error
	// ActiveSession returns ErrNoSession unless the session expires after now and
	// was last active after idleCutoff.
	ActiveSession(ctx context.Context, token Hash, now, idleCutoff time.Time) (Session, error)
	TouchSession(ctx context.Context, id uuid.UUID, now time.Time) error
	DeleteSession(ctx context.Context, token Hash) error
	DeleteExpiredSessions(ctx context.Context, now, idleCutoff time.Time) (int64, error)
}

type Service struct {
	repo     Repository
	provider Provider
	now      clock.Clock
}

func NewService(repo Repository, provider Provider, now clock.Clock) *Service {
	return &Service{repo: repo, provider: provider, now: now}
}

// randomToken returns size random bytes in a form that fits in URLs and cookies.
func randomToken(size int) string {
	b := make([]byte, size)
	_, _ = rand.Read(b) // Never fails. It aborts the process instead.
	return base64.RawURLEncoding.EncodeToString(b)
}
