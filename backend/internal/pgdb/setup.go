package pgdb

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/holos-os/holos/backend/internal/domain/setup"
	"github.com/holos-os/holos/backend/internal/pgdb/dbgen"
)

type SetupRepository struct {
	pool    *pgxpool.Pool
	queries *dbgen.Queries
}

var _ setup.Repository = (*SetupRepository)(nil)

func NewSetupRepository(pool *pgxpool.Pool) *SetupRepository {
	return &SetupRepository{pool: pool, queries: dbgen.New(pool)}
}

func (r *SetupRepository) Progress(ctx context.Context) (setup.Progress, error) {
	row, err := r.queries.GetSetupProgress(ctx)
	if err != nil {
		return setup.Progress{}, fmt.Errorf("get setup progress: %w", err)
	}
	return toProgress(row), nil
}

func (r *SetupRepository) UpdateProgress(ctx context.Context, change func(setup.Progress) (setup.Progress, error)) (setup.Progress, error) {
	var progress setup.Progress
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		queries := r.queries.WithTx(tx)
		row, err := queries.LockSetupProgress(ctx)
		if err != nil {
			return err
		}
		progress, err = change(toProgress(dbgen.GetSetupProgressRow(row)))
		if err != nil {
			return err
		}
		return queries.SaveSetupProgress(ctx, dbgen.SaveSetupProgressParams{
			SetupStep:        string(progress.Step),
			SetupCompletedAt: progress.CompletedAt,
		})
	})
	if err != nil {
		return setup.Progress{}, fmt.Errorf("update setup progress: %w", err)
	}
	return progress, nil
}

func toProgress(row dbgen.GetSetupProgressRow) setup.Progress {
	return setup.Progress{
		HasUsers:    row.HasUsers,
		Step:        setup.Step(row.SetupStep),
		CompletedAt: row.SetupCompletedAt,
	}
}
