package app_test

import (
	"errors"
	"testing"

	"go.uber.org/fx"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/app"
	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/setup"
)

func TestDependencyGraph(t *testing.T) {
	if err := fx.ValidateApp(app.Options(config.Config{}, zap.NewNop())); err != nil {
		t.Fatal(err)
	}
}

func TestBootstrapTokenIsRequiredOnlyUntilAUserExists(t *testing.T) {
	t.Parallel()
	i := newInstance(t)

	cfg := i.cfg
	for _, weak := range []config.Secret{"", "thirty-one-characters-are-fewer"} {
		cfg.BootstrapToken = weak
		if err := start(t, cfg); !errors.Is(err, setup.ErrWeakBootstrapToken) {
			t.Errorf("token of %d characters: got %v", len(weak), err)
		}
	}

	i.bootstrap(t, olive)
	cfg.BootstrapToken = ""
	if err := start(t, cfg); err != nil {
		t.Errorf("with a user: %v", err)
	}
}

// start runs a second server on the same database and stops it again.
func start(t *testing.T, cfg config.Config) error {
	t.Helper()
	server := fx.New(app.Options(cfg, zap.NewNop()))
	if err := server.Start(t.Context()); err != nil {
		return err
	}
	return server.Stop(t.Context())
}
