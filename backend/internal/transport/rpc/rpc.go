// Package rpc serves the Connect API. Handlers translate between generated
// messages and domain types, and hold no logic of their own.
package rpc

import (
	"connectrpc.com/connect/v2"
	"connectrpc.com/validate"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	"github.com/holos-os/holos/backend/gen/holos/auth/v1/authv1connect"
	"github.com/holos-os/holos/backend/gen/holos/dashboard/v1/dashboardv1connect"
	"github.com/holos-os/holos/backend/gen/holos/instance/v1/instancev1connect"
	"github.com/holos-os/holos/backend/gen/holos/preferences/v1/preferencesv1connect"
	"github.com/holos-os/holos/backend/gen/holos/setup/v1/setupv1connect"
)

// NewServer registers every service. The interceptors run in the order given,
// so a call is traced, then logged, then authorised and only then validated.
func NewServer(
	log *zap.Logger,
	tracing connect.ServerInterceptor,
	authenticator Authenticator,
	app *AppHandler,
	auth *AuthHandler,
	setup *SetupHandler,
	preferences *PreferencesHandler,
	instance *InstanceHandler,
	dashboard *DashboardHandler,
) *connect.Server {
	server := connect.NewServer(
		tracing,
		errorInterceptor(log),
		authInterceptor(authenticator),
		validate.NewServerInterceptor(),
	)
	appv1connect.RegisterAppServiceHandler(server, app)
	authv1connect.RegisterAuthServiceHandler(server, auth)
	setupv1connect.RegisterSetupServiceHandler(server, setup)
	preferencesv1connect.RegisterPreferencesServiceHandler(server, preferences)
	instancev1connect.RegisterInstanceServiceHandler(server, instance)
	dashboardv1connect.RegisterDashboardServiceHandler(server, dashboard)
	return server
}
