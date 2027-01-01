package rpc

import (
	"context"

	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
	"github.com/holos-os/holos/backend/gen/holos/setup/v1/setupv1connect"
	"github.com/holos-os/holos/backend/internal/domain/setup"
	"github.com/holos-os/holos/backend/internal/transport/cookies"
)

type SetupHandler struct{ setup *setup.Service }

var _ setupv1connect.SetupServiceHandler = (*SetupHandler)(nil)

func NewSetupHandler(service *setup.Service) *SetupHandler { return &SetupHandler{setup: service} }

func (h *SetupHandler) BeginSetup(ctx context.Context, req *setupv1.BeginSetupRequest) (*setupv1.BeginSetupResponse, error) {
	login, err := h.setup.Begin(ctx, req.GetBootstrapToken())
	if err != nil {
		return nil, err
	}
	setCookie(ctx, cookies.SetLogin(login.State))
	return &setupv1.BeginSetupResponse{RedirectUrl: login.RedirectURL}, nil
}

func (h *SetupHandler) CompleteSetupStep(ctx context.Context, req *setupv1.CompleteSetupStepRequest) (*setupv1.CompleteSetupStepResponse, error) {
	principal, _ := principalFrom(ctx)
	progress, err := h.setup.CompleteStep(ctx, principal.UserID, setupSteps.domain[req.GetStep()])
	if err != nil {
		return nil, err
	}
	return &setupv1.CompleteSetupStepResponse{
		State:       setupStates[progress.State()],
		CurrentStep: protoCurrentStep(progress),
	}, nil
}

// protoCurrentStep is unspecified unless setup is in progress.
func protoCurrentStep(p setup.Progress) setupv1.SetupStep {
	if p.State() != setup.InProgress {
		return setupv1.SetupStep_SETUP_STEP_UNSPECIFIED
	}
	return setupSteps.proto[p.Step]
}

var setupStates = map[setup.State]setupv1.SetupState{
	setup.BootstrapRequired: setupv1.SetupState_SETUP_STATE_BOOTSTRAP_REQUIRED,
	setup.InProgress:        setupv1.SetupState_SETUP_STATE_IN_PROGRESS,
	setup.Complete:          setupv1.SetupState_SETUP_STATE_COMPLETE,
}

var setupSteps = newEnum(map[setupv1.SetupStep]setup.Step{
	setupv1.SetupStep_SETUP_STEP_INSTANCE_SETTINGS: setup.StepInstanceSettings,
	setupv1.SetupStep_SETUP_STEP_PREFERENCES:       setup.StepPreferences,
	setupv1.SetupStep_SETUP_STEP_FINISH:            setup.StepFinish,
})
