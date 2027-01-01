package preferences

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
)

type repo struct{}

func (repo) Preferences(context.Context, uuid.UUID) (Preferences, error) { return Defaults(), nil }

func (repo) UpdatePreferences(context.Context, uuid.UUID, Changes, time.Time) (Preferences, error) {
	return Defaults(), nil
}

func TestUpdateChecksThatPlacesExist(t *testing.T) {
	service := NewService(repo{}, time.Now)
	for _, tt := range []struct {
		changes Changes
		want    error
	}{
		{Changes{}, nil},
		{Changes{Country: new("GB"), TimeZone: new("Europe/London")}, nil},
		{Changes{TimeZone: new("UTC")}, nil},
		{Changes{TimeZone: new("Asia/Calcutta")}, nil}, // Browsers still use some old names.
		{Changes{Country: new("UK")}, ErrUnknownCountry},
		{Changes{Country: new("gb")}, ErrUnknownCountry},
		{Changes{Country: new("")}, ErrUnknownCountry},
		{Changes{Country: new("SU")}, ErrUnknownCountry}, // Withdrawn
		{Changes{TimeZone: new("Europe/Atlantis")}, ErrUnknownTimeZone},
		{Changes{TimeZone: new("")}, ErrUnknownTimeZone},
		{Changes{TimeZone: new("Local")}, ErrUnknownTimeZone},
		{Changes{TimeZone: new("../../etc/passwd")}, ErrUnknownTimeZone},
	} {
		if _, err := service.Update(t.Context(), uuid.Nil, tt.changes); !errors.Is(err, tt.want) {
			t.Errorf("%+v: got %v, want %v", tt.changes, err, tt.want)
		}
	}
}

func TestCountries(t *testing.T) {
	if len(countries) != 249 {
		t.Errorf("ISO 3166-1 assigns 249 codes, got %d", len(countries))
	}
}
