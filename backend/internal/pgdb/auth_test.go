package pgdb_test

import (
	"crypto/sha256"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/pgdb"
	"github.com/holos-os/holos/backend/internal/pgdb/pgtest"
)

// Subjects are only unique within an issuer.
func TestSameSubjectFromAnotherIssuerIsAStranger(t *testing.T) {
	t.Parallel()
	repo := pgdb.NewAuthRepository(pgtest.New(t))
	now := time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)
	signIn := func(issuer, token string, bootstrap bool) error {
		return repo.SignIn(t.Context(), auth.Identity{Issuer: issuer, Subject: "olive"}, bootstrap,
			auth.NewSession{TokenHash: sha256.Sum256([]byte(token)), CreatedAt: now, ExpiresAt: now.Add(time.Hour)})
	}
	if err := signIn("https://id.example.com", "first", true); err != nil {
		t.Fatal(err)
	}
	if err := signIn("https://id.example.com", "second", false); err != nil {
		t.Errorf("the same person: %v", err)
	}
	if err := signIn("https://other.example.com", "third", false); !errors.Is(err, auth.ErrNotRegistered) {
		t.Errorf("another issuer: got %v, want ErrNotRegistered", err)
	}
}

// Several servers may clean up at once. Together they delete exactly what has
// expired.
func TestCleanup(t *testing.T) {
	t.Parallel()
	pool := pgtest.New(t)
	repo := pgdb.NewAuthRepository(pool)
	ctx := t.Context()
	start := time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)
	hash := func(name string) auth.Hash { return sha256.Sum256([]byte(name)) }

	attempt := func(name string, at time.Time) {
		t.Helper()
		if err := repo.CreateAttempt(ctx, auth.Attempt{StateHash: hash(name), CreatedAt: at, ExpiresAt: at.Add(auth.AttemptLifetime)}); err != nil {
			t.Fatal(err)
		}
	}
	session := func(name string, at time.Time) {
		t.Helper()
		if err := repo.SignIn(ctx, auth.Identity{Issuer: "i", Subject: "s"}, true,
			auth.NewSession{TokenHash: hash(name), CreatedAt: at, ExpiresAt: at.Add(auth.SessionLifetime)}); err != nil {
			t.Fatal(err)
		}
	}
	now := start.Add(auth.SessionLifetime)
	session("too old", start)
	if _, err := pool.Exec(ctx, `UPDATE sessions SET last_active_at = $1`, now); err != nil {
		t.Fatal(err)
	}
	session("idle", now.Add(-3*24*time.Hour))
	session("good", now.Add(-3*24*time.Hour+time.Second))
	attempt("old", now.Add(-auth.AttemptLifetime))
	attempt("recent", now.Add(-auth.AttemptLifetime+time.Second))

	service := auth.NewService(repo, nil, func() time.Time { return now })
	var sessions, attempts atomic.Int64
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			s, err := service.DeleteExpiredSessions(ctx)
			if err != nil {
				t.Error(err)
			}
			a, err := service.DeleteExpiredAttempts(ctx)
			if err != nil {
				t.Error(err)
			}
			sessions.Add(s)
			attempts.Add(a)
		})
	}
	wg.Wait()
	if sessions.Load() != 2 || attempts.Load() != 1 {
		t.Errorf("deleted %d sessions and %d attempts", sessions.Load(), attempts.Load())
	}
	if _, err := service.Authenticate(ctx, "good"); err != nil {
		t.Errorf("a good session is gone: %v", err)
	}
	if _, err := repo.ConsumeAttempt(ctx, hash("recent"), now); err != nil {
		t.Errorf("a recent attempt is gone: %v", err)
	}
}
