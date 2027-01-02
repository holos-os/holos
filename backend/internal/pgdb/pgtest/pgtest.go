// Package pgtest gives each test its own migrated PostgreSQL database.
//
// The first call in a test binary starts one container. Databases are cloned
// from a template, which takes milliseconds, so tests can run in parallel.
package pgtest

import (
	"context"
	"database/sql"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib" // Registers the "pgx" driver for pgtestdb.
	"github.com/peterldowns/pgtestdb"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/holos-os/holos/backend/internal/pgdb"
)

// image must match the postgres image in deploy/dev/compose.yaml.
const image = "postgres:18.7-alpine3.25@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5"

// New returns a pool on an empty database with every migration applied.
func New(t testing.TB) *pgxpool.Pool {
	t.Helper()
	return open(t, migrator{})
}

// NewEmpty returns a pool on a database without any migrations.
func NewEmpty(t testing.TB) *pgxpool.Pool {
	t.Helper()
	return open(t, pgtestdb.NoopMigrator{})
}

func open(t testing.TB, m pgtestdb.Migrator) *pgxpool.Pool {
	t.Helper()
	server, err := startServer()
	if err != nil {
		t.Fatalf("start PostgreSQL (is Docker running?): %v", err)
	}
	pool, err := pgxpool.New(t.Context(), pgtestdb.Custom(t, server, m).URL())
	if err != nil {
		t.Fatal(err)
	}
	// Cleanups run last in, first out, so this closes before pgtestdb drops the
	// database.
	t.Cleanup(pool.Close)
	return pool
}

// startServer leaves the container to Testcontainers' reaper, which removes it
// shortly after the test binary exits.
var startServer = sync.OnceValues(func() (pgtestdb.Config, error) {
	ctx := context.Background()
	c, err := postgres.Run(ctx, image,
		postgres.WithUsername("postgres"),
		postgres.WithPassword("postgres"),
		postgres.BasicWaitStrategies(),
		// Durability is worthless here and costs time.
		testcontainers.WithCmdArgs("-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"),
	)
	if err != nil {
		return pgtestdb.Config{}, err
	}
	host, err := c.Host(ctx)
	if err != nil {
		return pgtestdb.Config{}, err
	}
	port, err := c.MappedPort(ctx, "5432/tcp")
	if err != nil {
		return pgtestdb.Config{}, err
	}
	return pgtestdb.Config{
		DriverName: "pgx",
		Host:       host,
		Port:       port.Port(),
		User:       "postgres",
		Password:   "postgres",
		Database:   "postgres",
		Options:    "sslmode=disable",
	}, nil
})

// migrator runs the real migrations, so the template matches production.
type migrator struct{}

// Hash can be constant because the server never outlives the test binary.
func (migrator) Hash() (string, error) { return "holos", nil }

func (migrator) Migrate(ctx context.Context, db *sql.DB, _ pgtestdb.Config) error {
	_, err := pgdb.Migrate(ctx, db)
	return err
}
