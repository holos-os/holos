// Package cleanup deletes expired data while the server runs. Several instances
// may do this at once, because deleting something twice does no harm.
package cleanup

import (
	"context"
	"time"

	"go.uber.org/zap"
)

const (
	// Anybody can start sign-ins, so the abandoned ones must not pile up.
	interval = 5 * time.Minute
	timeout  = time.Minute
)

// Job deletes one kind of expired data and returns how many items it deleted.
type Job struct {
	Name string
	Run  func(context.Context) (int64, error)
}

// Run runs every job now and then every few minutes until ctx ends. A job that fails
// gets another chance next time.
func Run(ctx context.Context, log *zap.Logger, jobs ...Job) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		for _, job := range jobs {
			runOnce(ctx, log.With(zap.String("job", job.Name)), job)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func runOnce(ctx context.Context, log *zap.Logger, job Job) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	deleted, err := job.Run(ctx)
	switch {
	case ctx.Err() == context.Canceled: // The server is stopping.
	case err != nil:
		log.Error("cleanup failed", zap.Error(err))
	case deleted > 0:
		log.Info("cleaned up", zap.Int64("deleted", deleted))
	}
}
