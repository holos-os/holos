package setup

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
)

// stub is a repository and a bootstrapper.
type stub struct {
	Repository
	hasUsers bool
}

func (s stub) Progress(context.Context) (Progress, error) {
	return Progress{HasUsers: s.hasUsers}, nil
}

func (stub) BeginBootstrap(context.Context) (auth.Login, error) {
	return auth.Login{State: "begun"}, nil
}

// The server does not start with a weak token, but the database may be emptied
// while it runs.
func TestBeginRequiresAStrongToken(t *testing.T) {
	strong := strings.Repeat("x", minBootstrapTokenLength)
	for _, tt := range []struct {
		name, configured, given string
		hasUsers                bool
		err                     error
	}{
		{"right", strong, strong, false, nil},
		{"wrong", strong, strong + "x", false, ErrWrongBootstrapToken},
		{"none given", strong, "", false, ErrWrongBootstrapToken},
		{"none configured", "", "", false, ErrWrongBootstrapToken},
		{"weak", strong[1:], strong[1:], false, ErrWrongBootstrapToken},
		{"too late", strong, strong, true, ErrAlreadyBootstrapped},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s := stub{hasUsers: tt.hasUsers}
			login, err := NewService(s, s, nil, time.Now, tt.configured).Begin(t.Context(), tt.given)
			if !errors.Is(err, tt.err) || (login.State != "") != (tt.err == nil) {
				t.Errorf("got %+v, %v", login, err)
			}
		})
	}
}

func TestStepsAreDoneInOrder(t *testing.T) {
	now := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)
	earlier := now.Add(-time.Hour)
	at := func(step Step) Progress { return Progress{HasUsers: true, Step: step} }
	done := func(when time.Time) Progress {
		return Progress{HasUsers: true, Step: StepFinish, CompletedAt: &when}
	}
	for _, tt := range []struct {
		name    string
		from    Progress
		step    Step
		country string
		want    Progress
		err     error
	}{
		{"first step", at(StepInstanceSettings), StepInstanceSettings, "", at(StepPreferences), nil},
		{"preferences", at(StepPreferences), StepPreferences, "GB", at(StepFinish), nil},
		{"preferences without a country", at(StepPreferences), StepPreferences, "", at(StepPreferences), ErrCountryRequired},
		{"finish", at(StepFinish), StepFinish, "GB", done(now), nil},
		{"ahead by one", at(StepInstanceSettings), StepPreferences, "GB", at(StepInstanceSettings), ErrStepNotReached},
		{"ahead by two", at(StepInstanceSettings), StepFinish, "GB", at(StepInstanceSettings), ErrStepNotReached},
		{"again", at(StepFinish), StepInstanceSettings, "GB", at(StepFinish), nil},
		{"finish again", done(earlier), StepFinish, "GB", done(earlier), nil},
		{"first step after the end", done(earlier), StepInstanceSettings, "GB", done(earlier), nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := tt.from.complete(tt.step, preferences.Preferences{Country: tt.country}, now)
			same := got.Step == tt.want.Step && got.State() == tt.want.State() &&
				(got.CompletedAt == nil || got.CompletedAt.Equal(*tt.want.CompletedAt))
			if !same || !errors.Is(err, tt.err) {
				t.Errorf("got %+v, %v", got, err)
			}
		})
	}
}
