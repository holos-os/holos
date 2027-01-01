package pgdb_test

import (
	"errors"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5/stdlib"

	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/domain/setup"
	"github.com/holos-os/holos/backend/internal/pgdb"
	"github.com/holos-os/holos/backend/internal/pgdb/pgtest"
)

func TestFreshInstance(t *testing.T) {
	t.Parallel()
	pool := pgtest.New(t)

	settings, err := pgdb.NewInstanceRepository(pool).Settings(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if want := (instance.Settings{AccentColor: "#7c3aed"}); settings != want {
		t.Errorf("settings: got %+v, want %+v", settings, want)
	}

	progress, err := pgdb.NewSetupRepository(pool).Progress(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if want := (setup.Progress{Step: setup.StepInstanceSettings}); progress != want {
		t.Errorf("progress: got %+v, want %+v", progress, want)
	}
}

func TestMigrateRefusesNewerSchema(t *testing.T) {
	t.Parallel()
	pool := pgtest.New(t)
	if _, err := pool.Exec(t.Context(),
		`INSERT INTO goose_db_version (version_id, is_applied) VALUES (99999, true)`); err != nil {
		t.Fatal(err)
	}
	if _, err := pgdb.Migrate(t.Context(), stdlib.OpenDBFromPool(pool)); !errors.Is(err, pgdb.ErrSchemaTooNew) {
		t.Errorf("got %v, want ErrSchemaTooNew", err)
	}
}

func TestMigrateFromSeveralInstancesAtOnce(t *testing.T) {
	t.Parallel()
	pool := pgtest.NewEmpty(t)
	var wg sync.WaitGroup
	for range 3 {
		wg.Go(func() {
			if version, err := pgdb.Migrate(t.Context(), stdlib.OpenDBFromPool(pool)); err != nil || version == 0 {
				t.Errorf("version %d, error %v", version, err)
			}
		})
	}
	wg.Wait()
}
