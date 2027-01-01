package setup

import (
	"errors"
	"testing"
	"time"

	"github.com/holos-os/holos/backend/internal/domain/preferences"
)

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
