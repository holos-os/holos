// Package preferences holds the choices that each user makes for themselves.
package preferences

import (
	"context"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/domain/fault"
)

var (
	ErrInvalidAccentColor = fault.New(fault.Invalid, "The accent colour must look like #7c3aed.")
	ErrUnknownCountry     = fault.New(fault.Invalid, "That country does not exist.")
	ErrUnknownTimeZone    = fault.New(fault.Invalid, "That time zone does not exist.")
)

type Theme string

const (
	ThemeLight Theme = "light"
	ThemeDark  Theme = "dark"
)

// DateFormat names the order of the parts and what separates them.
type DateFormat string

const (
	DateDMYSlash DateFormat = "dmy_slash"
	DateMDYSlash DateFormat = "mdy_slash"
	DateYMDDash  DateFormat = "ymd_dash"
	DateDMYDot   DateFormat = "dmy_dot"
	DateDMYText  DateFormat = "dmy_text"
)

type TimeFormat string

const (
	Time12Hour TimeFormat = "12h"
	Time24Hour TimeFormat = "24h"
)

type WeekStart string

const (
	WeekStartMonday   WeekStart = "monday"
	WeekStartSaturday WeekStart = "saturday"
	WeekStartSunday   WeekStart = "sunday"
)

type Preferences struct {
	// Theme is empty until the user chooses one during setup.
	Theme Theme
	// AccentColor is #rrggbb in lower case.
	AccentColor string
	// Country is an ISO 3166-1 alpha-2 code. It is empty until the user chooses
	// one during setup.
	Country string
	// TimeZone is an IANA name.
	TimeZone   string
	DateFormat DateFormat
	TimeFormat TimeFormat
	WeekStart  WeekStart
}

// Defaults are what a new user starts with. Setup suggests better ones from the
// browser.
func Defaults() Preferences {
	return Preferences{
		AccentColor: "#7c3aed",
		TimeZone:    "UTC",
		DateFormat:  DateDMYSlash,
		TimeFormat:  Time24Hour,
		WeekStart:   WeekStartMonday,
	}
}

// Changes leaves every preference that is nil as it is.
type Changes struct {
	Theme *Theme
	// AccentColor may be in either case.
	AccentColor *string
	Country     *string
	TimeZone    *string
	DateFormat  *DateFormat
	TimeFormat  *TimeFormat
	WeekStart   *WeekStart
}

type Repository interface {
	Preferences(ctx context.Context, userID uuid.UUID) (Preferences, error)
	UpdatePreferences(ctx context.Context, userID uuid.UUID, changes Changes, now time.Time) (Preferences, error)
}

type Service struct {
	repo Repository
	now  clock.Clock
}

func NewService(repo Repository, now clock.Clock) *Service { return &Service{repo: repo, now: now} }

func (s *Service) Get(ctx context.Context, userID uuid.UUID) (Preferences, error) {
	return s.repo.Preferences(ctx, userID)
}

var hexColor = regexp.MustCompile(`^#[0-9a-f]{6}$`)

func (s *Service) Update(ctx context.Context, userID uuid.UUID, changes Changes) (Preferences, error) {
	if changes.AccentColor != nil {
		accent := strings.ToLower(*changes.AccentColor)
		if !hexColor.MatchString(accent) {
			return Preferences{}, ErrInvalidAccentColor
		}
		changes.AccentColor = &accent
	}
	if changes.Country != nil && !isCountry(*changes.Country) {
		return Preferences{}, ErrUnknownCountry
	}
	if changes.TimeZone != nil && !isTimeZone(*changes.TimeZone) {
		return Preferences{}, ErrUnknownTimeZone
	}
	return s.repo.UpdatePreferences(ctx, userID, changes, s.now())
}

func isTimeZone(name string) bool {
	// Go also accepts these, but they mean the server's own time zone and UTC.
	if name == "Local" || name == "" {
		return false
	}
	_, err := time.LoadLocation(name)
	return err == nil
}
