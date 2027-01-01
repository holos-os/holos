// Package instance holds the settings that apply to the whole instance.
package instance

import "context"

type Settings struct {
	// AccentColor is #rrggbb in lower case.
	AccentColor string
}

type Repository interface {
	Settings(ctx context.Context) (Settings, error)
}

type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo: repo} }

func (s *Service) Settings(ctx context.Context) (Settings, error) { return s.repo.Settings(ctx) }
