package pgdb

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/preferences"
	"github.com/holos-os/holos/backend/internal/pgdb/dbgen"
)

type AuthRepository struct {
	pool    *pgxpool.Pool
	queries *dbgen.Queries
}

var _ auth.Repository = (*AuthRepository)(nil)

func NewAuthRepository(pool *pgxpool.Pool) *AuthRepository {
	return &AuthRepository{pool: pool, queries: dbgen.New(pool)}
}

func (r *AuthRepository) CreateAttempt(ctx context.Context, attempt auth.Attempt) error {
	err := r.queries.CreateLoginAttempt(ctx, dbgen.CreateLoginAttemptParams{
		StateHash:           attempt.StateHash[:],
		Nonce:               attempt.Nonce,
		PKCEVerifier:        attempt.PKCEVerifier,
		ReturnPath:          attempt.ReturnPath,
		BootstrapAuthorized: attempt.BootstrapAuthorized,
		Now:                 attempt.CreatedAt,
		ExpiresAt:           attempt.ExpiresAt,
	})
	if err != nil {
		return fmt.Errorf("create login attempt: %w", err)
	}
	return nil
}

func (r *AuthRepository) ConsumeAttempt(ctx context.Context, state auth.Hash, now time.Time) (auth.Attempt, error) {
	row, err := r.queries.ConsumeLoginAttempt(ctx, dbgen.ConsumeLoginAttemptParams{StateHash: state[:], Now: now})
	if errors.Is(err, pgx.ErrNoRows) {
		return auth.Attempt{}, auth.ErrAttemptExpired
	}
	if err != nil {
		return auth.Attempt{}, fmt.Errorf("consume login attempt: %w", err)
	}
	return auth.Attempt{
		StateHash:           state,
		Nonce:               row.Nonce,
		PKCEVerifier:        row.PKCEVerifier,
		ReturnPath:          row.ReturnPath,
		BootstrapAuthorized: row.BootstrapAuthorized,
		CreatedAt:           row.CreatedAt,
		ExpiresAt:           row.ExpiresAt,
	}, nil
}

func (r *AuthRepository) DeleteExpiredAttempts(ctx context.Context, now time.Time) (int64, error) {
	n, err := r.queries.DeleteExpiredLoginAttempts(ctx, now)
	if err != nil {
		return 0, fmt.Errorf("delete expired login attempts: %w", err)
	}
	return n, nil
}

func (r *AuthRepository) SignIn(ctx context.Context, identity auth.Identity, bootstrap bool, session auth.NewSession) error {
	err := pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error {
		queries := r.queries.WithTx(tx)
		userID, err := findOrBootstrap(ctx, queries, identity, bootstrap, session.CreatedAt)
		if err != nil {
			return err
		}
		if err := queries.DeleteSessionByTokenHash(ctx, session.Replaces[:]); err != nil {
			return err
		}
		params := dbgen.CreateSessionParams{
			UserID:    userID,
			TokenHash: session.TokenHash[:],
			UserAgent: session.Client.UserAgent,
			Now:       session.CreatedAt,
			ExpiresAt: session.ExpiresAt,
		}
		if session.Client.IP.IsValid() {
			params.IPAddress = &session.Client.IP
		}
		return queries.CreateSession(ctx, params)
	})
	if err != nil {
		return fmt.Errorf("sign in: %w", err)
	}
	return nil
}

func findOrBootstrap(ctx context.Context, queries *dbgen.Queries, identity auth.Identity, bootstrap bool, now time.Time) (uuid.UUID, error) {
	if bootstrap {
		// Comes first so that the statements below see what an earlier holder
		// of the lock did.
		if err := queries.LockBootstrap(ctx); err != nil {
			return uuid.Nil, err
		}
	}
	id, err := queries.RefreshUserByIdentity(ctx, dbgen.RefreshUserByIdentityParams{
		OIDCIssuer:  identity.Issuer,
		OIDCSubject: identity.Subject,
		Name:        identity.Name,
		Email:       identity.Email,
		Now:         now,
	})
	if !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	if !bootstrap {
		return uuid.Nil, auth.ErrNotRegistered
	}
	if exists, err := queries.HasUsers(ctx); err != nil {
		return uuid.Nil, err
	} else if exists {
		return uuid.Nil, auth.ErrSetupClosed
	}
	return createAdministrator(ctx, queries, identity, now)
}

func createAdministrator(ctx context.Context, queries *dbgen.Queries, identity auth.Identity, now time.Time) (uuid.UUID, error) {
	id, err := queries.CreateUser(ctx, dbgen.CreateUserParams{
		OIDCIssuer:      identity.Issuer,
		OIDCSubject:     identity.Subject,
		Name:            identity.Name,
		Email:           identity.Email,
		IsInstanceAdmin: true,
		Now:             now,
	})
	if err != nil {
		return uuid.Nil, err
	}
	defaults := preferences.Defaults()
	return id, queries.CreatePreferences(ctx, dbgen.CreatePreferencesParams{
		UserID:      id,
		AccentColor: defaults.AccentColor,
		TimeZone:    defaults.TimeZone,
		DateFormat:  string(defaults.DateFormat),
		TimeFormat:  string(defaults.TimeFormat),
		WeekStart:   string(defaults.WeekStart),
		Now:         now,
	})
}

func (r *AuthRepository) ActiveSession(ctx context.Context, token auth.Hash, now, idleCutoff time.Time) (auth.Session, error) {
	row, err := r.queries.GetActiveSession(ctx, dbgen.GetActiveSessionParams{
		TokenHash:  token[:],
		Now:        now,
		IdleCutoff: idleCutoff,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return auth.Session{}, auth.ErrNoSession
	}
	if err != nil {
		return auth.Session{}, fmt.Errorf("get session: %w", err)
	}
	return auth.Session{
		Principal: auth.Principal{
			UserID:          row.UserID,
			SessionID:       row.ID,
			Name:            row.Name,
			Email:           row.Email,
			IsInstanceAdmin: row.IsInstanceAdmin,
		},
		LastActiveAt: row.LastActiveAt,
	}, nil
}

func (r *AuthRepository) TouchSession(ctx context.Context, id uuid.UUID, now time.Time) error {
	if err := r.queries.TouchSession(ctx, dbgen.TouchSessionParams{ID: id, Now: now}); err != nil {
		return fmt.Errorf("touch session: %w", err)
	}
	return nil
}

func (r *AuthRepository) DeleteSession(ctx context.Context, token auth.Hash) error {
	if err := r.queries.DeleteSessionByTokenHash(ctx, token[:]); err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func (r *AuthRepository) DeleteExpiredSessions(ctx context.Context, now, idleCutoff time.Time) (int64, error) {
	n, err := r.queries.DeleteExpiredSessions(ctx, dbgen.DeleteExpiredSessionsParams{Now: now, IdleCutoff: idleCutoff})
	if err != nil {
		return 0, fmt.Errorf("delete expired sessions: %w", err)
	}
	return n, nil
}
