// Package setup takes a new instance from no users to ready for use.
package setup

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/domain/fault"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
)

var (
	ErrAlreadyBootstrapped = fault.New(fault.FailedPrecondition, "This instance already has an administrator. Sign in instead.")
	ErrWrongBootstrapToken = fault.New(fault.PermissionDenied, "That bootstrap token is not correct.")
	ErrStepNotReached      = fault.New(fault.FailedPrecondition, "Finish the earlier setup steps first.")
	ErrCountryRequired     = fault.New(fault.FailedPrecondition, "Choose your country first.")

	// ErrWeakBootstrapToken is for the operator and stops the server.
	ErrWeakBootstrapToken = errors.New("HOLOS_BOOTSTRAP_TOKEN must have at least 32 characters until the first user exists")
)

const minBootstrapTokenLength = 32

// Step is one screen of the setup flow.
type Step string

const (
	StepInstanceSettings Step = "instance_settings"
	StepPreferences      Step = "preferences"
	StepFinish           Step = "finish"
)

var steps = []Step{StepInstanceSettings, StepPreferences, StepFinish}

type State int

const (
	// BootstrapRequired means that no user exists.
	BootstrapRequired State = iota + 1
	InProgress
	Complete
)

// Progress is what the database knows about setup.
type Progress struct {
	HasUsers bool
	// Step is the one to do next.
	Step Step
	// CompletedAt is nil until the last step is done.
	CompletedAt *time.Time
}

func (p Progress) State() State {
	switch {
	case !p.HasUsers:
		return BootstrapRequired
	case p.CompletedAt == nil:
		return InProgress
	default:
		return Complete
	}
}

// complete returns the progress after finishing a step. Finishing one again
// changes nothing.
func (p Progress) complete(step Step, prefs preferences.Preferences, now time.Time) (Progress, error) {
	current, finished := slices.Index(steps, p.Step), slices.Index(steps, step)
	switch {
	case finished > current:
		return p, ErrStepNotReached
	case finished < current || p.CompletedAt != nil:
		return p, nil
	case step == StepPreferences && prefs.Country == "":
		return p, ErrCountryRequired
	case step == StepFinish:
		p.CompletedAt = &now
	default:
		p.Step = steps[current+1]
	}
	return p, nil
}

type Repository interface {
	Progress(ctx context.Context) (Progress, error)
	// UpdateProgress stores what change returns. Calls take turns, so change
	// always sees the latest progress.
	UpdateProgress(ctx context.Context, change func(Progress) (Progress, error)) (Progress, error)
}

// Bootstrapper starts the sign-in that creates the first user.
type Bootstrapper interface {
	BeginBootstrap(ctx context.Context) (auth.Login, error)
}

// Preferences tells whether the user has made the choices that setup requires.
type Preferences interface {
	Get(ctx context.Context, userID uuid.UUID) (preferences.Preferences, error)
}

type Service struct {
	repo           Repository
	bootstrapper   Bootstrapper
	preferences    Preferences
	now            clock.Clock
	bootstrapToken string
}

func NewService(repo Repository, bootstrapper Bootstrapper, preferences Preferences, now clock.Clock, bootstrapToken string) *Service {
	return &Service{repo: repo, bootstrapper: bootstrapper, preferences: preferences, now: now, bootstrapToken: bootstrapToken}
}

// CheckBootstrapToken returns ErrWeakBootstrapToken if nobody could set up this
// instance safely. The token does not matter once a user exists.
func (s *Service) CheckBootstrapToken(ctx context.Context) error {
	progress, err := s.repo.Progress(ctx)
	if err != nil {
		return err
	}
	if !progress.HasUsers && !s.hasStrongToken() {
		return ErrWeakBootstrapToken
	}
	return nil
}

func (s *Service) hasStrongToken() bool { return len(s.bootstrapToken) >= minBootstrapTokenLength }

func (s *Service) Progress(ctx context.Context) (Progress, error) { return s.repo.Progress(ctx) }

// Begin exchanges the bootstrap token for a sign-in that creates the first user.
func (s *Service) Begin(ctx context.Context, bootstrapToken string) (auth.Login, error) {
	progress, err := s.repo.Progress(ctx)
	if err != nil {
		return auth.Login{}, err
	}
	if progress.HasUsers {
		return auth.Login{}, ErrAlreadyBootstrapped
	}
	// The startup check does not cover a database that is emptied later.
	if !s.hasStrongToken() || !equal(bootstrapToken, s.bootstrapToken) {
		return auth.Login{}, ErrWrongBootstrapToken
	}
	return s.bootstrapper.BeginBootstrap(ctx)
}

// equal takes the same time whatever a and b are. Hashing hides their lengths.
func equal(a, b string) bool {
	x, y := sha256.Sum256([]byte(a)), sha256.Sum256([]byte(b))
	return subtle.ConstantTimeCompare(x[:], y[:]) == 1
}

// CompleteStep records that a user has finished a step.
func (s *Service) CompleteStep(ctx context.Context, userID uuid.UUID, step Step) (Progress, error) {
	prefs, err := s.preferences.Get(ctx, userID)
	if err != nil {
		return Progress{}, err
	}
	return s.repo.UpdateProgress(ctx, func(current Progress) (Progress, error) {
		return current.complete(step, prefs, s.now())
	})
}
