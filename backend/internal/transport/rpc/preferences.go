package rpc

import (
	"context"

	preferencesv1 "github.com/holos-os/holos/backend/gen/holos/preferences/v1"
	"github.com/holos-os/holos/backend/gen/holos/preferences/v1/preferencesv1connect"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
)

type PreferencesHandler struct{ preferences *preferences.Service }

var _ preferencesv1connect.PreferencesServiceHandler = (*PreferencesHandler)(nil)

func NewPreferencesHandler(service *preferences.Service) *PreferencesHandler {
	return &PreferencesHandler{preferences: service}
}

func (h *PreferencesHandler) UpdatePreferences(ctx context.Context, req *preferencesv1.UpdatePreferencesRequest) (*preferencesv1.UpdatePreferencesResponse, error) {
	principal, _ := principalFrom(ctx)
	updated, err := h.preferences.Update(ctx, principal.UserID, preferences.Changes{
		Theme:       themes.optional(req.Theme),
		AccentColor: req.AccentColor,
		Country:     req.Country,
		TimeZone:    req.TimeZone,
		DateFormat:  dateFormats.optional(req.DateFormat),
		TimeFormat:  timeFormats.optional(req.TimeFormat),
		WeekStart:   weekStarts.optional(req.WeekStart),
	})
	if err != nil {
		return nil, err
	}
	return &preferencesv1.UpdatePreferencesResponse{Preferences: protoPreferences(updated)}, nil
}

func protoPreferences(p preferences.Preferences) *preferencesv1.Preferences {
	return &preferencesv1.Preferences{
		Theme:       themes.proto[p.Theme],
		AccentColor: p.AccentColor,
		Country:     p.Country,
		TimeZone:    p.TimeZone,
		DateFormat:  dateFormats.proto[p.DateFormat],
		TimeFormat:  timeFormats.proto[p.TimeFormat],
		WeekStart:   weekStarts.proto[p.WeekStart],
	}
}

var themes = newEnum(map[preferencesv1.Theme]preferences.Theme{
	preferencesv1.Theme_THEME_LIGHT: preferences.ThemeLight,
	preferencesv1.Theme_THEME_DARK:  preferences.ThemeDark,
})

var dateFormats = newEnum(map[preferencesv1.DateFormat]preferences.DateFormat{
	preferencesv1.DateFormat_DATE_FORMAT_DMY_SLASH: preferences.DateDMYSlash,
	preferencesv1.DateFormat_DATE_FORMAT_MDY_SLASH: preferences.DateMDYSlash,
	preferencesv1.DateFormat_DATE_FORMAT_YMD_DASH:  preferences.DateYMDDash,
	preferencesv1.DateFormat_DATE_FORMAT_DMY_DOT:   preferences.DateDMYDot,
	preferencesv1.DateFormat_DATE_FORMAT_DMY_TEXT:  preferences.DateDMYText,
})

var timeFormats = newEnum(map[preferencesv1.TimeFormat]preferences.TimeFormat{
	preferencesv1.TimeFormat_TIME_FORMAT_12_HOUR: preferences.Time12Hour,
	preferencesv1.TimeFormat_TIME_FORMAT_24_HOUR: preferences.Time24Hour,
})

var weekStarts = newEnum(map[preferencesv1.WeekStart]preferences.WeekStart{
	preferencesv1.WeekStart_WEEK_START_MONDAY:   preferences.WeekStartMonday,
	preferencesv1.WeekStart_WEEK_START_SATURDAY: preferences.WeekStartSaturday,
	preferencesv1.WeekStart_WEEK_START_SUNDAY:   preferences.WeekStartSunday,
})
