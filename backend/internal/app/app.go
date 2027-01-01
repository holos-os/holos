// Package app wires the application together. It is the only place that knows
// about Fx.
package app

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"sync"
	"time"

	"connectrpc.com/connect/v2"
	"connectrpc.com/otelconnect"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"go.uber.org/fx"
	"go.uber.org/fx/fxevent"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/buildinfo"
	"github.com/holos-os/holos/backend/internal/cleanup"
	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/domain/dashboard"
	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
	"github.com/holos-os/holos/backend/internal/domain/setup"
	"github.com/holos-os/holos/backend/internal/oidc"
	"github.com/holos-os/holos/backend/internal/pgdb"
	"github.com/holos-os/holos/backend/internal/telemetry"
	"github.com/holos-os/holos/backend/internal/transport"
	"github.com/holos-os/holos/backend/internal/transport/rpc"
	"github.com/holos-os/holos/backend/internal/transport/web"
)

// Migrations run during start, and a large one may take a while.
const startTimeout = 15 * time.Minute

// Docker kills a container 10 seconds after asking it to stop. Everything has to
// fit into that, so no single step may use it up.
const (
	stopTimeout = 9 * time.Second
	// drainTimeout is how long requests may take to finish.
	drainTimeout = 5 * time.Second
	// flushTimeout is how long sending the last telemetry may take.
	flushTimeout = 2 * time.Second
)

// Options describes the whole application. Hooks start in the order that their
// constructors run and stop in reverse. The public listener comes first, so that
// /healthz works during migrations, and the application's handler is the last to
// start and the first to stop.
func Options(cfg config.Config, log *zap.Logger) fx.Option {
	return fx.Options(
		fx.StartTimeout(startTimeout),
		fx.StopTimeout(stopTimeout),
		fx.WithLogger(func() fxevent.Logger { return failureLogger{log} }),
		fx.Supply(cfg, log),

		// Infrastructure
		fx.Provide(
			newTelemetry, newPool, clock.System,
			fx.Annotate(newOIDCProvider, fx.As(new(auth.Provider))),
		),

		// Repositories, each provided as the interface that its domain defines
		fx.Provide(
			fx.Annotate(pgdb.NewAuthRepository, fx.As(new(auth.Repository))),
			fx.Annotate(pgdb.NewInstanceRepository, fx.As(new(instance.Repository))),
			fx.Annotate(pgdb.NewPreferencesRepository, fx.As(new(preferences.Repository))),
			fx.Annotate(pgdb.NewSetupRepository, fx.As(new(setup.Repository))),
		),

		// Domain services
		fx.Provide(
			fx.Annotate(auth.NewService, fx.As(fx.Self()), fx.As(new(rpc.Authenticator))),
			dashboard.NewService,
			instance.NewService,
			fx.Annotate(preferences.NewService, fx.As(fx.Self()), fx.As(new(dashboard.Preferences))),
			newSetupService,
		),

		// Transport
		fx.Provide(
			rpc.NewAppHandler,
			rpc.NewAuthHandler,
			rpc.NewDashboardHandler,
			rpc.NewInstanceHandler,
			rpc.NewPreferencesHandler,
			rpc.NewSetupHandler,
			newTracingInterceptor,
			rpc.NewServer,
			newLoginHandler,
			newHTTPHandler,
			newPublicServer,
		),

		fx.Invoke(func(*publicServer) {}, serveMetrics, checkBootstrapToken, cleanUp, serveApplication),
	)
}

func newTelemetry(lc fx.Lifecycle, cfg config.Config, log *zap.Logger) (*telemetry.Telemetry, error) {
	t, err := telemetry.New(cfg, log)
	if err != nil {
		return nil, err
	}
	lc.Append(fx.StopHook(func(ctx context.Context) {
		ctx, cancel := context.WithTimeout(ctx, flushTimeout)
		defer cancel()
		if err := t.Shutdown(ctx); err != nil {
			log.Warn("could not send the last telemetry", zap.Error(err))
		}
	}))
	return t, nil
}

func newPool(lc fx.Lifecycle, cfg config.Config, log *zap.Logger) (*pgxpool.Pool, error) {
	pool, err := pgdb.Open(string(cfg.DatabaseURL))
	if err != nil {
		return nil, err
	}
	lc.Append(fx.StartStopHook(
		func(ctx context.Context) error {
			if err := pgdb.WaitReady(ctx, pool, log); err != nil {
				return err
			}
			db := stdlib.OpenDBFromPool(pool)
			defer db.Close()
			version, err := pgdb.Migrate(ctx, db)
			if err != nil {
				return err
			}
			log.Info("database ready", zap.Int64("schema_version", version))
			return nil
		},
		pool.Close,
	))
	return pool, nil
}

func newOIDCProvider(cfg config.Config, now clock.Clock, log *zap.Logger) *oidc.Provider {
	return oidc.New(cfg.OIDC, cfg.InstanceURL.JoinPath(transport.CallbackPath).String(), now, log)
}

func newSetupService(cfg config.Config, repo setup.Repository, a *auth.Service, p *preferences.Service, now clock.Clock) *setup.Service {
	return setup.NewService(repo, a, p, now, string(cfg.BootstrapToken))
}

func newTracingInterceptor(t *telemetry.Telemetry) (connect.ServerInterceptor, error) {
	return otelconnect.NewServerInterceptor(
		otelconnect.WithTracerProvider(t.Tracer),
		otelconnect.WithMeterProvider(t.Meter),
	)
}

func newLoginHandler(cfg config.Config, service *auth.Service, t *telemetry.Telemetry, log *zap.Logger) *transport.LoginHandler {
	return transport.NewLoginHandler(service, cfg.TrustedProxies, t.Tracer, log)
}

func newHTTPHandler(cfg config.Config, server *connect.Server, login *transport.LoginHandler, pool *pgxpool.Pool, log *zap.Logger) (http.Handler, error) {
	return transport.NewHandler(cfg.InstanceURL, server, login, web.Assets(), pool.Ping, log)
}

// checkBootstrapToken refuses to start an instance that nobody could set up.
func checkBootstrapToken(lc fx.Lifecycle, service *setup.Service) {
	lc.Append(fx.StartHook(service.CheckBootstrapToken))
}

// cleanUp runs in the background. Stopping waits for it, so that the database
// does not close underneath it.
func cleanUp(lc fx.Lifecycle, a *auth.Service, log *zap.Logger) {
	ctx, cancel := context.WithCancel(context.Background())
	var running sync.WaitGroup
	lc.Append(fx.StartStopHook(
		func() {
			running.Go(func() {
				cleanup.Run(ctx, log,
					cleanup.Job{Name: "expired sessions", Run: a.DeleteExpiredSessions},
					cleanup.Job{Name: "expired login attempts", Run: a.DeleteExpiredAttempts},
				)
			})
		},
		func() {
			cancel()
			running.Wait()
		},
	))
}

type publicServer struct {
	*http.Server
	gate *transport.Gate
}

func newPublicServer(lc fx.Lifecycle, sd fx.Shutdowner, cfg config.Config, log *zap.Logger) *publicServer {
	gate := new(transport.Gate)
	return &publicServer{gate: gate, Server: serve(lc, sd, log.With(
		zap.String("version", buildinfo.Version),
		zap.Stringer("instance_url", cfg.InstanceURL),
	), "http", cfg.HTTPAddr, gate)}
}

// serveApplication lets requests in once everything else has started. They end
// before anything that they use stops.
func serveApplication(lc fx.Lifecycle, server *publicServer, handler http.Handler, log *zap.Logger) {
	lc.Append(fx.StartStopHook(
		func() { server.gate.Open(handler) },
		func(ctx context.Context) error {
			ctx, cancel := context.WithTimeout(ctx, drainTimeout)
			defer cancel()
			if err := server.Shutdown(ctx); err != nil {
				log.Warn("closing connections that are still busy", zap.Error(err))
				return server.Close()
			}
			return nil
		},
	))
}

func serveMetrics(lc fx.Lifecycle, sd fx.Shutdowner, cfg config.Config, t *telemetry.Telemetry, log *zap.Logger) {
	if !cfg.Metrics.Enabled {
		return
	}
	mux := http.NewServeMux()
	mux.Handle("GET /metrics", t.Metrics)
	serve(lc, sd, log, "metrics", cfg.Metrics.Addr, mux)
}

// serve runs a listener for as long as the application does. If it fails later
// on, the whole process exits with an error. Stopping does not wait for requests.
func serve(lc fx.Lifecycle, sd fx.Shutdowner, log *zap.Logger, name, addr string, handler http.Handler) *http.Server {
	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       2 * time.Minute,
		ErrorLog:          zap.NewStdLog(log),
	}
	lc.Append(fx.StartStopHook(
		func(ctx context.Context) error {
			listener, err := new(net.ListenConfig).Listen(ctx, "tcp", addr)
			if err != nil {
				return fmt.Errorf("start %s listener: %w", name, err)
			}
			log.Info("listening", zap.String("server", name), zap.Stringer("addr", listener.Addr()))
			go func() {
				if err := server.Serve(listener); !errors.Is(err, http.ErrServerClosed) {
					log.Error("server stopped", zap.String("server", name), zap.Error(err))
					_ = sd.Shutdown(fx.ExitCode(1))
				}
			}()
			return nil
		},
		server.Close,
	))
	return server
}

// failureLogger reports why the application did not start or stop cleanly. Fx
// would otherwise also describe every constructor and repeat each failure.
type failureLogger struct{ log *zap.Logger }

func (l failureLogger) LogEvent(event fxevent.Event) {
	switch e := event.(type) {
	case *fxevent.Started:
		if e.Err != nil {
			l.log.Error("could not start", zap.Error(e.Err))
		}
	case *fxevent.Stopped:
		if e.Err != nil {
			l.log.Error("could not stop cleanly", zap.Error(e.Err))
		}
	}
}
