package app_test

import (
	"testing"
	"time"

	"connectrpc.com/connect/v2"

	dashboardv1 "github.com/holos-os/holos/backend/gen/holos/dashboard/v1"
	"github.com/holos-os/holos/backend/gen/holos/dashboard/v1/dashboardv1connect"
	preferencesv1 "github.com/holos-os/holos/backend/gen/holos/preferences/v1"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
)

func TestIdleSessionsExpire(t *testing.T) {
	t.Parallel()
	const idleLimit = 3 * 24 * time.Hour
	i := newInstance(t)
	b := i.bootstrap(t, olive)

	i.clock.Advance(idleLimit - time.Second)
	if !b.signedIn(t) {
		t.Fatal("expired too early")
	}
	// That request counted as activity, so the limit starts again.
	i.clock.Advance(idleLimit - time.Second)
	if !b.signedIn(t) {
		t.Fatal("activity did not extend the session")
	}
	i.clock.Advance(idleLimit)
	if b.signedIn(t) {
		t.Error("still good at the idle limit")
	}
}

func TestActiveSessionsExpireToo(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	b := i.bootstrap(t, olive)
	for range 29 {
		i.clock.Advance(24 * time.Hour)
		if !b.signedIn(t) {
			t.Fatal("expired too early")
		}
	}
	i.clock.Advance(24*time.Hour - time.Second)
	if !b.signedIn(t) {
		t.Fatal("expired one second early")
	}
	i.clock.Advance(time.Second)
	if b.signedIn(t) {
		t.Error("still good after 30 days")
	}
}

func TestActivityIsWrittenAtMostEveryFiveMinutes(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	b := i.bootstrap(t, olive)
	start := i.clock.Now()
	for _, tt := range []struct{ elapsed, recorded time.Duration }{
		{5*time.Minute - time.Second, 0},
		{5 * time.Minute, 5 * time.Minute},
		{9 * time.Minute, 5 * time.Minute},
		{10 * time.Minute, 10 * time.Minute},
	} {
		i.clock.Advance(start.Add(tt.elapsed).Sub(i.clock.Now()))
		b.appState(t)
		var lastActive time.Time
		if err := i.pool.QueryRow(t.Context(), `SELECT last_active_at FROM sessions`).Scan(&lastActive); err != nil {
			t.Fatal(err)
		}
		if got := lastActive.Sub(start); got != tt.recorded {
			t.Errorf("after %s: recorded %s, want %s", tt.elapsed, got, tt.recorded)
		}
	}
}

// Holos has no way to add a second user yet, so the test does it by hand.
func TestUsersAreKeptApart(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	admin := i.bootstrap(t, olive)
	if _, err := i.pool.Exec(t.Context(), `
		WITH member AS (
			INSERT INTO users (oidc_issuer, oidc_subject, created_at, updated_at)
			VALUES ($1, $2, now(), now())
			RETURNING id
		)
		INSERT INTO user_preferences (user_id, theme, accent_color, time_zone, date_format, time_format, week_start, updated_at)
		SELECT id, 'light', '#7c3aed', 'UTC', 'dmy_slash', '24h', 'monday', now() FROM member`, i.provider.URL, sam.Subject); err != nil {
		t.Fatal(err)
	}
	member := i.newBrowser(t)
	if got := member.signIn(t, sam); got != "/" {
		t.Fatalf("led to %s", got)
	}

	admin.updatePreferences(t, &preferencesv1.UpdatePreferencesRequest{AccentColor: new("#15803d")})
	if got := member.appState(t).GetViewer().GetPreferences().GetAccentColor(); got != "#7c3aed" {
		t.Errorf("the member's accent became %s", got)
	}
	before := admin.appState(t).GetViewer().GetPreferences()
	// At noon UTC on 1 March it is already 2 March in Kiritimati.
	member.updatePreferences(t, &preferencesv1.UpdatePreferencesRequest{
		Theme:       new(preferencesv1.Theme_THEME_DARK),
		AccentColor: new("#be185d"),
		Country:     new("KI"),
		TimeZone:    new("Pacific/Kiritimati"),
	})
	after := admin.appState(t).GetViewer()
	if after.GetUser().GetName() != olive.Name || after.GetPreferences().String() != before.String() {
		t.Errorf("the other user changed: %v", after)
	}
	viewer := member.appState(t).GetViewer()
	if viewer.GetUser().GetName() != sam.Name || viewer.GetPreferences().GetCountry() != "KI" ||
		viewer.GetPreferences().GetAccentColor() != "#be185d" || len(viewer.GetPermissions()) != 2 {
		t.Errorf("member: %v", viewer)
	}
	for b, want := range map[*browser]string{admin: "2027-03-01", member: "2027-03-02"} {
		dashboard, err := dashboardv1connect.NewDashboardServiceClient(b.rpc).GetDashboard(t.Context(), &dashboardv1.GetDashboardRequest{})
		if err != nil || dashboard.GetToday() != want || len(dashboard.GetEvents()) != 0 {
			t.Errorf("got %v, %v, want %s", dashboard, err, want)
		}
	}

	if _, err := member.completeStep(t, setupv1.SetupStep_SETUP_STEP_APPEARANCE); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Errorf("member works on setup: %v", err)
	}
}
