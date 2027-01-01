package pgdb

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"

	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"
)

//go:embed migrations/*.sql
var embedded embed.FS

// ErrSchemaTooNew means a later release of Holos has migrated the database.
// Running this one against it could corrupt data.
var ErrSchemaTooNew = errors.New("the database schema is newer than this version of Holos supports")

func migrations() fs.FS {
	dir, err := fs.Sub(embedded, "migrations")
	if err != nil {
		panic(err) // The path is a constant.
	}
	return dir
}

// Migrate brings the schema up to date and returns its version. Instances that
// start together take turns through an advisory lock.
func Migrate(ctx context.Context, db *sql.DB) (int64, error) {
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return 0, fmt.Errorf("migrate database: %w", err)
	}
	provider, err := goose.NewProvider(goose.DialectPostgres, db, migrations(), goose.WithSessionLocker(locker))
	if err != nil {
		return 0, fmt.Errorf("migrate database: %w", err)
	}

	if _, err := supportedVersion(ctx, provider); err != nil {
		return 0, err
	}
	if _, err := provider.Up(ctx); err != nil {
		return 0, fmt.Errorf("migrate database: %w", err)
	}
	// A newer instance may have migrated while this one waited for the lock.
	return supportedVersion(ctx, provider)
}

func supportedVersion(ctx context.Context, provider *goose.Provider) (int64, error) {
	current, newest, err := provider.GetVersions(ctx)
	if err != nil {
		return 0, fmt.Errorf("read database version: %w", err)
	}
	if current > newest {
		return 0, fmt.Errorf("%w: the database is at version %d and this build knows up to %d. Run a newer version of Holos",
			ErrSchemaTooNew, current, newest)
	}
	return current, nil
}
