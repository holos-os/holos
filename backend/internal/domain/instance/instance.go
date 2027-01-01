// Package instance holds the settings that apply to the whole instance.
package instance

import (
	"context"
	"regexp"
	"strings"

	"github.com/holos-os/holos/backend/internal/domain/fault"
)

var ErrInvalidAccentColor = fault.New(fault.Invalid, "The accent colour must look like #7c3aed.")

type Settings struct {
	// AccentColor is #rrggbb in lower case.
	AccentColor string
}

// Changes leaves every setting that is nil as it is.
type Changes struct {
	// AccentColor may be in either case.
	AccentColor *string
}

type Repository interface {
	Settings(ctx context.Context) (Settings, error)
	UpdateSettings(ctx context.Context, changes Changes) (Settings, error)
}

type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo: repo} }

func (s *Service) Settings(ctx context.Context) (Settings, error) { return s.repo.Settings(ctx) }

var hexColor = regexp.MustCompile(`^#[0-9a-f]{6}$`)

func (s *Service) UpdateSettings(ctx context.Context, changes Changes) (Settings, error) {
	if changes.AccentColor != nil {
		accent := strings.ToLower(*changes.AccentColor)
		if !hexColor.MatchString(accent) {
			return Settings{}, ErrInvalidAccentColor
		}
		changes.AccentColor = &accent
	}
	return s.repo.UpdateSettings(ctx, changes)
}
