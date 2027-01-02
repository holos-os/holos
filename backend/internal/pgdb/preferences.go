package pgdb

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/holos-os/holos/backend/internal/domain/preferences"
	"github.com/holos-os/holos/backend/internal/pgdb/dbgen"
)

type PreferencesRepository struct{ queries *dbgen.Queries }

var _ preferences.Repository = (*PreferencesRepository)(nil)

func NewPreferencesRepository(pool *pgxpool.Pool) *PreferencesRepository {
	return &PreferencesRepository{queries: dbgen.New(pool)}
}

func (r *PreferencesRepository) Preferences(ctx context.Context, userID uuid.UUID) (preferences.Preferences, error) {
	row, err := r.queries.GetPreferences(ctx, userID)
	if err != nil {
		return preferences.Preferences{}, fmt.Errorf("get preferences: %w", err)
	}
	return toPreferences(row), nil
}

func (r *PreferencesRepository) UpdatePreferences(ctx context.Context, userID uuid.UUID, changes preferences.Changes, now time.Time) (preferences.Preferences, error) {
	row, err := r.queries.UpdatePreferences(ctx, dbgen.UpdatePreferencesParams{
		UserID:      userID,
		Theme:       (*string)(changes.Theme),
		AccentColor: changes.AccentColor,
		Country:     changes.Country,
		TimeZone:    changes.TimeZone,
		DateFormat:  (*string)(changes.DateFormat),
		TimeFormat:  (*string)(changes.TimeFormat),
		WeekStart:   (*string)(changes.WeekStart),
		Now:         now,
	})
	if err != nil {
		return preferences.Preferences{}, fmt.Errorf("update preferences: %w", err)
	}
	return toPreferences(row), nil
}

func toPreferences(row dbgen.UserPreference) preferences.Preferences {
	p := preferences.Preferences{
		AccentColor: row.AccentColor,
		TimeZone:    row.TimeZone,
		DateFormat:  preferences.DateFormat(row.DateFormat),
		TimeFormat:  preferences.TimeFormat(row.TimeFormat),
		WeekStart:   preferences.WeekStart(row.WeekStart),
	}
	if row.Theme != nil {
		p.Theme = preferences.Theme(*row.Theme)
	}
	if row.Country != nil {
		p.Country = *row.Country
	}
	return p
}
