// Command holos runs the Holos server. It is configured entirely through
// environment variables, which .env.example documents.
package main

import (
	"fmt"
	"os"
	_ "time/tzdata" // Time zones must work on hosts without a database of them.

	"go.uber.org/fx"

	"github.com/holos-os/holos/backend/internal/app"
	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/telemetry"
)

func main() {
	cfg, err := config.Load(os.LookupEnv)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	log, err := telemetry.NewLogger(cfg.Log)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	// Run exits with a non-zero code when starting, serving or stopping fails.
	fx.New(app.Options(cfg, log)).Run()
}
