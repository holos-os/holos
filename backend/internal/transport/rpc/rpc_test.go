package rpc

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connectinprocess"
	"github.com/google/uuid"
	"go.uber.org/zap"
	"google.golang.org/protobuf/reflect/protoreflect"

	authzv1 "github.com/holos-os/holos/backend/gen/holos/authz/v1"
	dashboardv1 "github.com/holos-os/holos/backend/gen/holos/dashboard/v1"
	"github.com/holos-os/holos/backend/gen/holos/dashboard/v1/dashboardv1connect"
	instancev1 "github.com/holos-os/holos/backend/gen/holos/instance/v1"
	"github.com/holos-os/holos/backend/gen/holos/instance/v1/instancev1connect"
	preferencesv1 "github.com/holos-os/holos/backend/gen/holos/preferences/v1"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/dashboard"
	"github.com/holos-os/holos/backend/internal/domain/fault"
	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
	"github.com/holos-os/holos/backend/internal/domain/setup"
	"github.com/holos-os/holos/backend/internal/transport/cookies"
)

func untraced(next connect.ServerFunc) connect.ServerFunc { return next }

// sessions maps session tokens to the users they belong to.
type sessions map[string]auth.Principal

func (s sessions) Authenticate(_ context.Context, token string) (auth.Principal, error) {
	if token == "database-down" {
		return auth.Principal{}, errors.New("dial tcp 10.0.0.1:5432: refused")
	}
	if p, ok := s[token]; ok {
		return p, nil
	}
	return auth.Principal{}, auth.ErrNoSession
}

type instanceRepo struct{}

func (instanceRepo) Settings(context.Context) (instance.Settings, error) {
	return instance.Settings{AccentColor: "#7c3aed"}, nil
}

func (r instanceRepo) UpdateSettings(ctx context.Context, _ instance.Changes) (instance.Settings, error) {
	return r.Settings(ctx)
}

type preferencesRepo struct{}

func (preferencesRepo) Preferences(context.Context, uuid.UUID) (preferences.Preferences, error) {
	return preferences.Defaults(), nil
}

func (r preferencesRepo) UpdatePreferences(ctx context.Context, id uuid.UUID, _ preferences.Changes, _ time.Time) (preferences.Preferences, error) {
	return r.Preferences(ctx, id)
}

type setupRepo struct{}

func (setupRepo) Progress(context.Context) (setup.Progress, error) {
	return setup.Progress{HasUsers: true, Step: setup.StepPreferences}, nil
}

func (r setupRepo) UpdateProgress(ctx context.Context, _ func(setup.Progress) (setup.Progress, error)) (setup.Progress, error) {
	return r.Progress(ctx)
}

// newTestServer has storage that never changes. Nothing can sign in or out.
func newTestServer(users sessions) *connect.Server {
	instances := instance.NewService(instanceRepo{})
	prefs := preferences.NewService(preferencesRepo{}, time.Now)
	setups := setup.NewService(setupRepo{}, nil, prefs, time.Now, "")
	return NewServer(zap.NewNop(), untraced, users,
		NewAppHandler(instances, setups, prefs),
		NewAuthHandler(nil),
		NewSetupHandler(setups),
		NewPreferencesHandler(prefs),
		NewInstanceHandler(instances),
		NewDashboardHandler(dashboard.NewService(prefs, time.Now)),
	)
}

func newTestClient() *connect.Client {
	return connect.NewClient(connectinprocess.New(newTestServer(sessions{"admin": {IsInstanceAdmin: true}, "member": {}})))
}

func as(t *testing.T, token string) context.Context {
	ctx, info := connect.NewClientContext(t.Context())
	if token != "" {
		info.RequestHeader().Set("Cookie", cookies.Session+"="+token)
	}
	return ctx
}

func TestEveryMethodHasARule(t *testing.T) {
	count := 0
	for spec := range newTestServer(nil).Specs() {
		count++
		if _, _, ok := ruleFor(spec); !ok {
			t.Errorf("%s needs a valid (holos.authz.v1.rule) option", spec.Procedure)
		}
	}
	if count == 0 {
		t.Error("no methods are registered")
	}
}

// Connect also serves these methods over GET, which skips the protection against
// cross-site requests. Add one here only if it never writes.
func TestOnlyReadsAllowGET(t *testing.T) {
	want := []string{
		"/holos.app.v1.AppService/GetAppState",
		"/holos.dashboard.v1.DashboardService/GetDashboard",
	}
	var got []string
	for spec := range newTestServer(nil).Specs() {
		if spec.IdempotencyLevel == connect.IdempotencyNoSideEffects {
			got = append(got, spec.Procedure)
		}
	}
	slices.Sort(got)
	if !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestEveryPermissionIsMapped(t *testing.T) {
	for number, name := range authzv1.Permission_name {
		p := authzv1.Permission(number)
		if _, ok := permissions[p]; !ok && p != authzv1.Permission_PERMISSION_UNSPECIFIED {
			t.Errorf("%s has no domain permission", name)
		}
	}
}

// A value without a counterpart would reach the domain as an empty string.
func TestEveryEnumValueIsMapped(t *testing.T) {
	check := func(enum protoreflect.Enum, mapped int) {
		t.Helper()
		// The first value is UNSPECIFIED.
		if d := enum.Descriptor(); d.Values().Len()-1 != mapped {
			t.Errorf("%s: %d values are mapped", d.FullName(), mapped)
		}
	}
	check(setupv1.SetupState(0), len(setupStates))
	check(setupv1.SetupStep(0), len(setupSteps.proto))
	check(preferencesv1.Theme(0), len(themes.proto))
	check(preferencesv1.DateFormat(0), len(dateFormats.proto))
	check(preferencesv1.TimeFormat(0), len(timeFormats.proto))
	check(preferencesv1.WeekStart(0), len(weekStarts.proto))
}

func TestMethodsWithoutARuleAreDenied(t *testing.T) {
	handler := authInterceptor(sessions{})(func(context.Context, connect.Spec, connect.ServerStream) error {
		t.Error("the handler must not run")
		return nil
	})
	if err := handler(t.Context(), connect.Spec{Procedure: "/holos.test.v1.TestService/NoRule"}, nil); !errors.Is(err, errNotAllowed) {
		t.Errorf("got %v, want errNotAllowed", err)
	}
}

func TestPermissionsAreEnforced(t *testing.T) {
	client := newTestClient()
	personal := func(ctx context.Context) error {
		_, err := dashboardv1connect.NewDashboardServiceClient(client).GetDashboard(ctx, &dashboardv1.GetDashboardRequest{})
		return err
	}
	administrative := func(ctx context.Context) error {
		_, err := instancev1connect.NewInstanceServiceClient(client).UpdateInstanceSettings(ctx, &instancev1.UpdateInstanceSettingsRequest{})
		return err
	}
	for _, tt := range []struct {
		name, token string
		call        func(context.Context) error
		refused     connect.Code
	}{
		{"anonymous personal", "", personal, connect.CodeUnauthenticated},
		{"unknown session", "stale", personal, connect.CodeUnauthenticated},
		{"member personal", "member", personal, 0},
		{"member administrative", "member", administrative, connect.CodePermissionDenied},
		{"admin personal", "admin", personal, 0},
		{"admin administrative", "admin", administrative, 0},
		{"session lookup fails", "database-down", personal, connect.CodeInternal},
	} {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.call(as(t, tt.token))
			if tt.refused == 0 && err != nil || tt.refused != 0 && connect.CodeOf(err) != tt.refused {
				t.Errorf("got %v, want %v", err, tt.refused)
			}
		})
	}
}

func TestRequestsAreValidated(t *testing.T) {
	accent := "purple"
	_, err := instancev1connect.NewInstanceServiceClient(newTestClient()).
		UpdateInstanceSettings(as(t, "admin"), &instancev1.UpdateInstanceSettingsRequest{AccentColor: &accent})
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("got %v, want invalid argument", err)
	}
}

func TestOnlyDeliberateErrorsReachTheCaller(t *testing.T) {
	taken := fault.New(fault.AlreadyExists, "That name is taken.")
	for _, tt := range []struct {
		err     error
		code    connect.Code
		message string
	}{
		{fmt.Errorf("create tag: %w", taken), connect.CodeAlreadyExists, "That name is taken."},
		{errors.New("pq: password=hunter2"), connect.CodeInternal, "Something went wrong."},
		{connect.NewError(connect.CodeInternal, "hunter2"), connect.CodeInternal, "Something went wrong."},
		{recovered(func() error { panic("hunter2") }), connect.CodeInternal, "Something went wrong."},
	} {
		got := publicError(tt.err)
		if got.Code() != tt.code || got.Message() != tt.message || strings.Contains(got.Message(), "hunter2") {
			t.Errorf("%v: got %v %q", tt.err, got.Code(), got.Message())
		}
	}
}
