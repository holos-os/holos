package rpc

import (
	"context"
	"errors"
	"net/http"
	"slices"

	"connectrpc.com/connect/v2"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"

	authzv1 "github.com/holos-os/holos/backend/gen/holos/authz/v1"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/authz"
	"github.com/holos-os/holos/backend/internal/domain/fault"
)

// SessionCookie holds the session token.
const SessionCookie = "__Host-holos_session"

var errNotAllowed = fault.New(fault.PermissionDenied, "You are not allowed to do that.")

// Authenticator resolves a session token. It returns auth.ErrNoSession when the
// token is not good, and any other error only when it could not find out.
type Authenticator interface {
	Authenticate(ctx context.Context, token string) (auth.Principal, error)
}

// permissions maps the values that protos use to the domain's own.
var permissions = map[authzv1.Permission]authz.Permission{
	authzv1.Permission_PERMISSION_PREFERENCES_WRITE:       authz.PreferencesWrite,
	authzv1.Permission_PERMISSION_DASHBOARD_READ:          authz.DashboardRead,
	authzv1.Permission_PERMISSION_SETUP_MANAGE:            authz.SetupManage,
	authzv1.Permission_PERMISSION_INSTANCE_SETTINGS_WRITE: authz.InstanceSettingsWrite,
}

// authInterceptor identifies the caller and enforces the rule in the method's
// proto options. Without a usable rule the call is refused.
func authInterceptor(authenticator Authenticator) connect.ServerInterceptor {
	return func(next connect.ServerFunc) connect.ServerFunc {
		return func(ctx context.Context, spec connect.Spec, stream connect.ServerStream) error {
			public, required, ok := ruleFor(spec)
			if !ok {
				return errNotAllowed
			}
			principal, err := authenticate(ctx, authenticator)
			switch {
			case err == nil:
				ctx = context.WithValue(ctx, principalKey{}, principal)
			case public && errors.Is(err, auth.ErrNoSession):
				// Anonymous callers may continue.
			default:
				return err
			}
			if !public && !principal.Can(required) {
				return errNotAllowed
			}
			return next(ctx, spec, stream)
		}
	}
}

// ruleFor reads a method's rule. ok is false if it is missing or meaningless.
func ruleFor(spec connect.Spec) (public bool, required authz.Permission, ok bool) {
	method, isMethod := spec.Schema.(protoreflect.MethodDescriptor)
	if !isMethod {
		return false, "", false
	}
	rule, _ := proto.GetExtension(method.Options(), authzv1.E_Rule).(*authzv1.MethodRule)
	switch r := rule.GetRule().(type) {
	case *authzv1.MethodRule_Public:
		return r.Public, "", r.Public
	case *authzv1.MethodRule_Permission:
		required, ok = permissions[r.Permission]
		return false, required, ok
	default:
		return false, "", false
	}
}

func authenticate(ctx context.Context, authenticator Authenticator) (auth.Principal, error) {
	info, ok := connect.CallInfoForServerContext(ctx)
	if !ok {
		return auth.Principal{}, auth.ErrNoSession
	}
	request := http.Request{Header: http.Header{"Cookie": info.RequestHeader().Values("Cookie")}}
	cookie, err := request.Cookie(SessionCookie)
	if err != nil {
		return auth.Principal{}, auth.ErrNoSession
	}
	return authenticator.Authenticate(ctx, cookie.Value)
}

type principalKey struct{}

// principalFrom returns the signed-in user. ok is always true in methods that
// require a permission.
func principalFrom(ctx context.Context) (principal auth.Principal, ok bool) {
	principal, ok = ctx.Value(principalKey{}).(auth.Principal)
	return principal, ok
}

// protoPermissions lists what a user may do, in the order of the proto enum.
func protoPermissions(principal auth.Principal) []authzv1.Permission {
	var granted []authzv1.Permission
	for p, name := range permissions {
		if principal.Can(name) {
			granted = append(granted, p)
		}
	}
	slices.Sort(granted)
	return granted
}
