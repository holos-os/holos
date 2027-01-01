// Package authz defines what users may do. There are no stored roles: instance
// administrators hold every permission and everyone else holds the personal ones.
package authz

import "slices"

// Permission names one thing a caller may be allowed to do. Each has a
// counterpart in proto/holos/authz/v1/authz.proto.
type Permission string

const (
	PreferencesWrite      Permission = "preferences.write"
	DashboardRead         Permission = "dashboard.read"
	SetupManage           Permission = "setup.manage"
	InstanceSettingsWrite Permission = "instance.settings.write"
)

// personal permissions only reach data that belongs to the caller.
var personal = []Permission{PreferencesWrite, DashboardRead}

var administrative = []Permission{SetupManage, InstanceSettingsWrite}

// Granted returns the permissions a user holds.
func Granted(isInstanceAdmin bool) []Permission {
	if isInstanceAdmin {
		return slices.Concat(personal, administrative)
	}
	return slices.Clone(personal)
}
