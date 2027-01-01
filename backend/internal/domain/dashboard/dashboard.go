// Package dashboard puts together the page that users see first.
package dashboard

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
)

// Dashboard is one user's day.
type Dashboard struct {
	// Today is the calendar date in the user's time zone. Its time of day has no
	// meaning.
	Today time.Time
}

// Preferences finds out where the user is.
type Preferences interface {
	Get(ctx context.Context, userID uuid.UUID) (preferences.Preferences, error)
}

type Service struct {
	preferences Preferences
	now         clock.Clock
}

func NewService(preferences Preferences, now clock.Clock) *Service {
	return &Service{preferences: preferences, now: now}
}

func (s *Service) Get(ctx context.Context, userID uuid.UUID) (Dashboard, error) {
	p, err := s.preferences.Get(ctx, userID)
	if err != nil {
		return Dashboard{}, err
	}
	zone, err := time.LoadLocation(p.TimeZone)
	if err != nil {
		return Dashboard{}, fmt.Errorf("load the user's time zone: %w", err)
	}
	return Dashboard{Today: s.now().In(zone)}, nil
}
