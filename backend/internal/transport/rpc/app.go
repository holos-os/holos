package rpc

import (
	"context"

	appv1 "github.com/holos-os/holos/backend/gen/holos/app/v1"
	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	instancev1 "github.com/holos-os/holos/backend/gen/holos/instance/v1"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/domain/setup"
)

type AppHandler struct {
	instance *instance.Service
	setup    *setup.Service
}

var _ appv1connect.AppServiceHandler = (*AppHandler)(nil)

func NewAppHandler(instance *instance.Service, setup *setup.Service) *AppHandler {
	return &AppHandler{instance: instance, setup: setup}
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
		InstanceSettings: &instancev1.InstanceSettings{AccentColor: settings.AccentColor},
	}
	if principal, ok := principalFrom(ctx); ok {
		// The name, email and preferences follow with the domain packages that
		// own them.
		state.Viewer = &appv1.Viewer{
			User:        &appv1.User{Id: principal.UserID.String()},
			Permissions: protoPermissions(principal),
		}
		if progress.State() == setup.InProgress {
			state.Viewer.SetupStep = setupSteps[progress.Step]
		}
	}
	return state, nil
}

var setupStates = map[setup.State]setupv1.SetupState{
	setup.BootstrapRequired: setupv1.SetupState_SETUP_STATE_BOOTSTRAP_REQUIRED,
	setup.InProgress:        setupv1.SetupState_SETUP_STATE_IN_PROGRESS,
	setup.Complete:          setupv1.SetupState_SETUP_STATE_COMPLETE,
}

var setupSteps = map[setup.Step]setupv1.SetupStep{
	setup.StepInstanceSettings: setupv1.SetupStep_SETUP_STEP_INSTANCE_SETTINGS,
	setup.StepPreferences:      setupv1.SetupStep_SETUP_STEP_PREFERENCES,
	setup.StepFinish:           setupv1.SetupStep_SETUP_STEP_FINISH,
}
