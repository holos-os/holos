package rpc

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connectinprocess"
	"go.uber.org/zap"

	authzv1 "github.com/holos-os/holos/backend/gen/holos/authz/v1"
	dashboardv1 "github.com/holos-os/holos/backend/gen/holos/dashboard/v1"
	"github.com/holos-os/holos/backend/gen/holos/dashboard/v1/dashboardv1connect"
	instancev1 "github.com/holos-os/holos/backend/gen/holos/instance/v1"
	"github.com/holos-os/holos/backend/gen/holos/instance/v1/instancev1connect"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/fault"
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

func newTestClient() *connect.Client {
	users := sessions{"admin": {IsInstanceAdmin: true}, "member": {}}
	return connect.NewClient(connectinprocess.New(NewServer(zap.NewNop(), untraced, users, &AppHandler{})))
}

func as(t *testing.T, token string) context.Context {
	ctx, info := connect.NewClientContext(t.Context())
	if token != "" {
		info.RequestHeader().Set("Cookie", SessionCookie+"="+token)
	}
	return ctx
}

func TestEveryMethodHasARule(t *testing.T) {
	count := 0
	for spec := range NewServer(zap.NewNop(), untraced, sessions{}, &AppHandler{}).Specs() {
		count++
		if _, _, ok := ruleFor(spec); !ok {
			t.Errorf("%s needs a valid (holos.authz.v1.rule) option", spec.Procedure)
		}
	}
	if count == 0 {
		t.Error("no methods are registered")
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

func TestMethodsWithoutARuleAreDenied(t *testing.T) {
	handler := authInterceptor(sessions{})(func(context.Context, connect.Spec, connect.ServerStream) error {
		t.Error("the handler must not run")
		return nil
	})
	if err := handler(t.Context(), connect.Spec{Procedure: "/holos.test.v1.TestService/NoRule"}, nil); !errors.Is(err, errNotAllowed) {
		t.Errorf("got %v, want errNotAllowed", err)
	}
}

// The services behind these calls may not exist yet. What matters is whether
// the call gets past authorisation.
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
			code := connect.CodeOf(tt.call(as(t, tt.token)))
			gotThrough := code != connect.CodeUnauthenticated && code != connect.CodePermissionDenied && code != connect.CodeInternal
			if tt.refused == 0 && !gotThrough || tt.refused != 0 && code != tt.refused {
				t.Errorf("got %v, want %v", code, tt.refused)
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
