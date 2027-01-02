package dashboard_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/holos-os/holos/backend/internal/domain/dashboard"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
)

type livesIn string

func (zone livesIn) Get(context.Context, uuid.UUID) (preferences.Preferences, error) {
	return preferences.Preferences{TimeZone: string(zone)}, nil
}

func TestTodayIsTheUsersDate(t *testing.T) {
	for _, tt := range []struct{ zone, now, want string }{
		{"UTC", "2027-12-31T23:59:59Z", "2027-12-31"},
		{"UTC", "2028-01-01T00:00:00Z", "2028-01-01"},
		{"Pacific/Kiritimati", "2027-12-31T10:00:00Z", "2028-01-01"}, // +14
		{"Pacific/Pago_Pago", "2028-01-01T10:59:59Z", "2027-12-31"},  // -11
		{"Asia/Kathmandu", "2027-06-01T18:15:00Z", "2027-06-02"},     // +5:45
		// London is at UTC in winter and an hour ahead from 28 March 2027.
		{"Europe/London", "2027-03-27T23:30:00Z", "2027-03-27"},
		{"Europe/London", "2027-03-28T22:59:59Z", "2027-03-28"},
		{"Europe/London", "2027-03-28T23:00:00Z", "2027-03-29"},
		// It goes back on 31 October, so that day lasts 25 hours.
		{"Europe/London", "2027-10-30T23:00:00Z", "2027-10-31"},
		{"Europe/London", "2027-10-31T23:59:59Z", "2027-10-31"},
		{"Europe/London", "2027-11-01T00:00:00Z", "2027-11-01"},
		// Santiago has no midnight on 5 September, because 00:00 becomes 01:00.
		{"America/Santiago", "2027-09-05T03:59:59Z", "2027-09-04"},
		{"America/Santiago", "2027-09-05T04:00:00Z", "2027-09-05"},
	} {
		now, err := time.Parse(time.RFC3339, tt.now)
		if err != nil {
			t.Fatal(err)
		}
		d, err := dashboard.NewService(livesIn(tt.zone), func() time.Time { return now }).Get(t.Context(), uuid.Nil)
		if got := d.Today.Format(time.DateOnly); err != nil || got != tt.want {
			t.Errorf("%s at %s: got %s, %v, want %s", tt.zone, tt.now, got, err, tt.want)
		}
	}
}
