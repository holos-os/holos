package app_test

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/pressly/goose/v3/lock"
	"go.uber.org/fx"
	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"

	"github.com/holos-os/holos/backend/internal/app"
	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/clock"
	"github.com/holos-os/holos/backend/internal/pgdb/pgtest"
)

// eventually waits for something that happens in the background.
func eventually(t *testing.T, what string, done func() bool) {
	t.Helper()
	for deadline := time.Now().Add(20 * time.Second); !done(); time.Sleep(10 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("gave up waiting for %s", what)
		}
	}
}

func jsonLogger(out *logBuffer) *zap.Logger {
	return zap.New(zapcore.NewCore(zapcore.NewJSONEncoder(zap.NewProductionEncoderConfig()), out, zap.DebugLevel))
}

// address waits until the public listener is open and returns where.
func address(t *testing.T, logs *logBuffer) string {
	t.Helper()
	var found []string
	eventually(t, "the listener", func() bool {
		found = regexp.MustCompile(`"addr":"([^"]+)"`).FindStringSubmatch(logs.String())
		return found != nil
	})
	return found[1]
}

func TestExpiredDataIsDeletedInTheBackground(t *testing.T) {
	t.Parallel()
	i := newInstance(t)
	i.bootstrap(t, olive).visit(t, "/auth/login")
	remaining := func() (n int) {
		t.Helper()
		if err := i.pool.QueryRow(t.Context(),
			`SELECT (SELECT count(*) FROM sessions) + (SELECT count(*) FROM login_attempts)`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := remaining(); n != 2 {
		t.Fatalf("%d rows instead of a session and a sign-in", n)
	}

	// The jobs run as soon as a server starts.
	i.clock.Advance(31 * 24 * time.Hour)
	server := fx.New(app.Options(i.cfg, zap.NewNop()), fx.Replace(clock.Clock(i.clock.Now)))
	if err := server.Start(t.Context()); err != nil {
		t.Fatal(err)
	}
	eventually(t, "the cleanup", func() bool { return remaining() == 0 })
	if err := server.Stop(t.Context()); err != nil {
		t.Error(err)
	}
}

func TestOnlyHealthAnswersDuringMigration(t *testing.T) {
	t.Parallel()
	pool := pgtest.NewEmpty(t)
	cfg := newInstance(t).cfg
	cfg.DatabaseURL = config.Secret(pool.Config().ConnString())

	// Another server is migrating.
	conn, err := pool.Acquire(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	if _, err := conn.Exec(t.Context(), `SELECT pg_advisory_lock($1)`, lock.DefaultLockID); err != nil {
		t.Fatal(err)
	}

	logs := &logBuffer{}
	server := fx.New(app.Options(cfg, jsonLogger(logs)))
	started := make(chan error, 1)
	go func() { started <- server.Start(t.Context()) }()
	url := "http://" + address(t, logs)
	check := func(path string, want int) {
		t.Helper()
		res, err := http.Get(url + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != want {
			t.Errorf("%s: got %d, want %d", path, res.StatusCode, want)
		}
	}
	check("/healthz", 200)
	check("/readyz", 503)
	check("/auth/login", 503)
	if len(started) != 0 {
		t.Fatal("started without waiting for the migration")
	}

	if _, err := conn.Exec(t.Context(), `SELECT pg_advisory_unlock($1)`, lock.DefaultLockID); err != nil {
		t.Fatal(err)
	}
	if err := <-started; err != nil {
		t.Fatal(err)
	}
	check("/healthz", 200)
	check("/readyz", 200)
	if err := server.Stop(t.Context()); err != nil {
		t.Error(err)
	}
}

// Docker kills a container that takes longer than 10 seconds to stop.
func TestStoppingDoesNotWaitForSlowRequests(t *testing.T) {
	t.Parallel()
	logs := &logBuffer{}
	server := fx.New(app.Options(newInstance(t).cfg, jsonLogger(logs)))
	if err := server.Start(t.Context()); err != nil {
		t.Fatal(err)
	}
	conn, err := new(net.Dialer).DialContext(t.Context(), "tcp", address(t, logs))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	// The handler asks for the rest of the body, which never comes.
	fmt.Fprint(conn, "POST /api/holos.setup.v1.SetupService/BeginSetup HTTP/1.1\r\nHost: holos\r\n"+
		"Content-Type: application/json\r\nContent-Length: 100\r\nExpect: 100-continue\r\n\r\n")
	answer := make([]byte, 64)
	if n, err := conn.Read(answer); err != nil || !strings.Contains(string(answer[:n]), "100 Continue") {
		t.Fatalf("got %q, %v", answer[:n], err)
	}

	begun := time.Now()
	if err := server.Stop(context.Background()); err != nil {
		t.Errorf("stop: %v", err)
	}
	if took := time.Since(begun); took > 9*time.Second {
		t.Errorf("took %s", took)
	}
	if _, err := io.ReadAll(conn); err != nil && !strings.Contains(err.Error(), "reset") {
		t.Errorf("the connection was not closed: %v", err)
	}
}
