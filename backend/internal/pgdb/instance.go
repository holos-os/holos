package pgdb

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/holos-os/holos/backend/internal/domain/instance"
	"github.com/holos-os/holos/backend/internal/pgdb/dbgen"
)

type InstanceRepository struct{ queries *dbgen.Queries }

var _ instance.Repository = (*InstanceRepository)(nil)

func NewInstanceRepository(pool *pgxpool.Pool) *InstanceRepository {
	return &InstanceRepository{queries: dbgen.New(pool)}
}

func (r *InstanceRepository) Settings(ctx context.Context) (instance.Settings, error) {
	accent, err := r.queries.GetInstanceSettings(ctx)
	if err != nil {
		return instance.Settings{}, fmt.Errorf("get instance settings: %w", err)
	}
	return instance.Settings{AccentColor: accent}, nil
}

func (r *InstanceRepository) UpdateSettings(ctx context.Context, changes instance.Changes) (instance.Settings, error) {
	accent, err := r.queries.UpdateInstanceSettings(ctx, changes.AccentColor)
	if err != nil {
		return instance.Settings{}, fmt.Errorf("update instance settings: %w", err)
	}
	return instance.Settings{AccentColor: accent}, nil
}
