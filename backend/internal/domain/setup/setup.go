// Package setup takes a new instance from no users to ready for use.
package setup

import "context"

// Step is one screen of the setup flow.
type Step string

const (
	StepInstanceSettings Step = "instance_settings"
	StepPreferences      Step = "preferences"
	StepFinish           Step = "finish"
)

type State int

const (
	// BootstrapRequired means that no user exists.
	BootstrapRequired State = iota + 1
	InProgress
	Complete
)

// Progress is what the database knows about setup.
type Progress struct {
	HasUsers  bool
	Step      Step
	Completed bool
}

func (p Progress) State() State {
	switch {
	case !p.HasUsers:
		return BootstrapRequired
	case !p.Completed:
		return InProgress
	default:
		return Complete
	}
}

type Repository interface {
	Progress(ctx context.Context) (Progress, error)
}

type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo: repo} }

func (s *Service) Progress(ctx context.Context) (Progress, error) { return s.repo.Progress(ctx) }
