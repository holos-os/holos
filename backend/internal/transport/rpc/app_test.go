package rpc

import (
	"context"
	"testing"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connectinprocess"
	"github.com/google/uuid"
	"go.uber.org/zap"
	"google.golang.org/protobuf/proto"

	appv1 "github.com/holos-os/holos/backend/gen/holos/app/v1"
	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	authzv1 "github.com/holos-os/holos/backend/gen/holos/authz/v1"
	instancev1 "github.com/holos-os/holos/backend/gen/holos/instance/v1"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/domain/setup"
)

type instanceRepo struct{}

func (instanceRepo) Settings(context.Context) (instance.Settings, error) {
	return instance.Settings{AccentColor: "#7c3aed"}, nil
}

type setupRepo struct{}

func (setupRepo) Progress(context.Context) (setup.Progress, error) {
	return setup.Progress{HasUsers: true, Step: setup.StepPreferences}, nil
}

func TestAppStateDependsOnTheCaller(t *testing.T) {
	userID := uuid.MustParse("00000000-0000-4000-8000-000000000001")
	app := NewAppHandler(instance.NewService(instanceRepo{}), setup.NewService(setupRepo{}))
	server := NewServer(zap.NewNop(), untraced, sessions{"member": {UserID: userID}}, app)
	client := appv1connect.NewAppServiceClient(connect.NewClient(connectinprocess.New(server)))

	anonymous := &appv1.GetAppStateResponse{
		SetupState:       setupv1.SetupState_SETUP_STATE_IN_PROGRESS,
		InstanceSettings: &instancev1.InstanceSettings{AccentColor: "#7c3aed"},
	}
	member := proto.CloneOf(anonymous)
	member.Viewer = &appv1.Viewer{
		User: &appv1.User{Id: userID.String()},
		Permissions: []authzv1.Permission{
			authzv1.Permission_PERMISSION_PREFERENCES_WRITE,
			authzv1.Permission_PERMISSION_DASHBOARD_READ,
		},
		SetupStep: setupv1.SetupStep_SETUP_STEP_PREFERENCES,
	}

	for token, want := range map[string]*appv1.GetAppStateResponse{"": anonymous, "expired": anonymous, "member": member} {
		got, err := client.GetAppState(as(t, token), &appv1.GetAppStateRequest{})
		if err != nil {
			t.Errorf("token %q: %v", token, err)
		} else if !proto.Equal(got, want) {
			t.Errorf("token %q:\ngot  %v\nwant %v", token, got, want)
		}
	}
}
