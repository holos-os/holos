package pgdb

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/holos-os/holos/backend/internal/domain/setup"
	"github.com/holos-os/holos/backend/internal/pgdb/dbgen"
)

type SetupRepository struct{ queries *dbgen.Queries }

var _ setup.Repository = (*SetupRepository)(nil)

func NewSetupRepository(pool *pgxpool.Pool) *SetupRepository {
	return &SetupRepository{queries: dbgen.New(pool)}
}

func (r *SetupRepository) Progress(ctx context.Context) (setup.Progress, error) {
	row, err := r.queries.GetSetupProgress(ctx)
	if err != nil {
		return setup.Progress{}, fmt.Errorf("get setup progress: %w", err)
	}
	return setup.Progress{
		HasUsers:  row.HasUsers,
		Step:      setup.Step(row.SetupStep),
		Completed: row.SetupCompletedAt != nil,
	}, nil
}
