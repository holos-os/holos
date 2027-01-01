package cleanup

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"go.uber.org/zap"
)

func TestJobsRunRegularlyUntilStopped(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var broken, working atomic.Int64
		var stopped atomic.Bool
		ctx, cancel := context.WithCancel(t.Context())
		go func() {
			Run(ctx, zap.NewNop(),
				Job{"broken", func(context.Context) (int64, error) { broken.Add(1); return 0, errors.New("database down") }},
				Job{"working", func(context.Context) (int64, error) { working.Add(1); return 1, nil }},
			)
			stopped.Store(true)
		}()

		synctest.Wait()
		if broken.Load() != 1 || working.Load() != 1 {
			t.Errorf("at the start: %d and %d runs", broken.Load(), working.Load())
		}
		time.Sleep(2*interval + time.Second)
		synctest.Wait()
		if broken.Load() != 3 || working.Load() != 3 {
			t.Errorf("two intervals later: %d and %d runs", broken.Load(), working.Load())
		}
		cancel()
		synctest.Wait()
		if !stopped.Load() {
			t.Error("still running after being stopped")
		}
	})
}
