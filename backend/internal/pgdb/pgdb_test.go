package pgdb_test

import (
	"errors"
	"sync"
	"testing"
	"time"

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

func TestSetupProgressChangesTakeTurns(t *testing.T) {
	t.Parallel()
	pool := pgtest.New(t)
	repo := pgdb.NewSetupRepository(pool)
	ctx := t.Context()

	seenBySecond := make(chan setup.Step, 1)
	var wg sync.WaitGroup
	_, err := repo.UpdateProgress(ctx, func(p setup.Progress) (setup.Progress, error) {
		wg.Go(func() {
			if _, err := repo.UpdateProgress(ctx, func(p setup.Progress) (setup.Progress, error) {
				seenBySecond <- p.Step
				return p, nil
			}); err != nil {
				t.Error(err)
			}
		})
		// Goes on once the second change waits, or has wrongly begun.
		for waiting := false; !waiting && len(seenBySecond) == 0; time.Sleep(time.Millisecond) {
			if err := pool.QueryRow(ctx, `SELECT EXISTS (
				SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'
			)`).Scan(&waiting); err != nil {
				return p, err
			}
		}
		p.Step = setup.StepPreferences
		return p, nil
	})
	wg.Wait()
	if err != nil {
		t.Fatal(err)
	}
	if got := <-seenBySecond; got != setup.StepPreferences {
		t.Errorf("the second change started from %q", got)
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
