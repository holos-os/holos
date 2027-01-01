package app_test

import (
	"testing"

	"go.uber.org/fx"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/app"
	"github.com/holos-os/holos/backend/internal/config"
)

func TestDependencyGraph(t *testing.T) {
	if err := fx.ValidateApp(app.Options(config.Config{}, zap.NewNop())); err != nil {
		t.Fatal(err)
	}
}
