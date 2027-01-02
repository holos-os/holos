// Package pgdb stores domain data in PostgreSQL. Each file implements the
// repository interface of one domain package, using the queries that sqlc
// generates into dbgen.
package pgdb

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.uber.org/zap"
)

// connectTimeout allows for a database that starts at the same time as Holos.
const connectTimeout = 30 * time.Second

// Open returns a pool without connecting. Call WaitReady before using it.
func Open(databaseURL string) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
	return pool, nil
}

// WaitReady retries until the database answers. It gives up early when the
// server answers with a refusal that waiting cannot fix, such as a bad password.
func WaitReady(ctx context.Context, pool *pgxpool.Pool, log *zap.Logger) error {
	ctx, cancel := context.WithTimeout(ctx, connectTimeout)
	defer cancel()
	for {
		err := pool.Ping(ctx)
		if err == nil {
			return nil
		}
		const startingUp = "57P03"
		if pgErr, ok := errors.AsType[*pgconn.PgError](err); ok && pgErr.Code != startingUp {
			return fmt.Errorf("connect to database: %w", err)
		}
		log.Warn("waiting for the database", zap.Error(err))
		select {
		case <-ctx.Done():
			return fmt.Errorf("connect to database: gave up after %s: %w", connectTimeout, err)
		case <-time.After(time.Second):
		}
	}
}
