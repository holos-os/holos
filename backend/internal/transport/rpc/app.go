package rpc

import (
	"context"

	appv1 "github.com/holos-os/holos/backend/gen/holos/app/v1"
	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
	"github.com/holos-os/holos/backend/internal/domain/setup"
)

type AppHandler struct {
	instance    *instance.Service
	setup       *setup.Service
	preferences *preferences.Service
}

var _ appv1connect.AppServiceHandler = (*AppHandler)(nil)

func NewAppHandler(instance *instance.Service, setup *setup.Service, preferences *preferences.Service) *AppHandler {
	return &AppHandler{instance: instance, setup: setup, preferences: preferences}
}

// GetAppState must reveal nothing about users to anonymous callers.
func (h *AppHandler) GetAppState(ctx context.Context, _ *appv1.GetAppStateRequest) (*appv1.GetAppStateResponse, error) {
	settings, err := h.instance.Settings(ctx)
	if err != nil {
		return nil, err
	}
	progress, err := h.setup.Progress(ctx)
	if err != nil {
		return nil, err
	}
	state := &appv1.GetAppStateResponse{
		SetupState:       setupStates[progress.State()],
		InstanceSettings: protoInstanceSettings(settings),
	}
	principal, ok := principalFrom(ctx)
	if !ok {
		return state, nil
	}
	prefs, err := h.preferences.Get(ctx, principal.UserID)
	if err != nil {
		return nil, err
	}
	state.Viewer = &appv1.Viewer{
		User:        &appv1.User{Id: principal.UserID.String(), Name: principal.Name, Email: principal.Email},
		Preferences: protoPreferences(prefs),
		Permissions: protoPermissions(principal),
		SetupStep:   protoCurrentStep(progress),
	}
	return state, nil
}
