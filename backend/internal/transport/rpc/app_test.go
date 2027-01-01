package rpc

import (
	"testing"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connectinprocess"
	"github.com/google/uuid"
	"google.golang.org/protobuf/proto"

	appv1 "github.com/holos-os/holos/backend/gen/holos/app/v1"
	"github.com/holos-os/holos/backend/gen/holos/app/v1/appv1connect"
	authzv1 "github.com/holos-os/holos/backend/gen/holos/authz/v1"
	instancev1 "github.com/holos-os/holos/backend/gen/holos/instance/v1"
	preferencesv1 "github.com/holos-os/holos/backend/gen/holos/preferences/v1"
	setupv1 "github.com/holos-os/holos/backend/gen/holos/setup/v1"
)

func TestAppStateDependsOnTheCaller(t *testing.T) {
	userID := uuid.MustParse("00000000-0000-4000-8000-000000000001")
	server := newTestServer(sessions{"member": {UserID: userID, Name: "Olive", Email: "olive@example.com"}})
	client := appv1connect.NewAppServiceClient(connect.NewClient(connectinprocess.New(server)))

	anonymous := &appv1.GetAppStateResponse{
		SetupState:       setupv1.SetupState_SETUP_STATE_IN_PROGRESS,
		InstanceSettings: &instancev1.InstanceSettings{AccentColor: "#7c3aed"},
	}
	member := proto.CloneOf(anonymous)
	member.Viewer = &appv1.Viewer{
		User: &appv1.User{Id: userID.String(), Name: "Olive", Email: "olive@example.com"},
		Preferences: &preferencesv1.Preferences{
			Theme:      preferencesv1.Theme_THEME_LIGHT,
			TimeZone:   "UTC",
			DateFormat: preferencesv1.DateFormat_DATE_FORMAT_DMY_SLASH,
			TimeFormat: preferencesv1.TimeFormat_TIME_FORMAT_24_HOUR,
			WeekStart:  preferencesv1.WeekStart_WEEK_START_MONDAY,
		},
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
