package auth

import (
	"context"
	"time"
)

const (
	// SessionLifetime is how long a session lasts at most.
	SessionLifetime = 30 * 24 * time.Hour
	// sessionIdleLimit ends a session that has not been used for this long.
	sessionIdleLimit = 3 * 24 * time.Hour
	// activityInterval limits how often using a session writes to the database.
	activityInterval = 5 * time.Minute

	sessionTokenBytes = 64
)

// Authenticate returns the user that a session token belongs to, or
// ErrNoSession.
func (s *Service) Authenticate(ctx context.Context, token string) (Principal, error) {
	now := s.now()
	session, err := s.repo.ActiveSession(ctx, hash(token), now, now.Add(-sessionIdleLimit))
	if err != nil {
		return Principal{}, err
	}
	if now.Sub(session.LastActiveAt) >= activityInterval {
		if err := s.repo.TouchSession(ctx, session.Principal.SessionID, now); err != nil {
			return Principal{}, err
		}
	}
	return session.Principal, nil
}

// Logout ends a session. It succeeds if there is none.
func (s *Service) Logout(ctx context.Context, token string) error {
	return s.repo.DeleteSession(ctx, hash(token))
}

// DeleteExpiredSessions removes sessions that Authenticate no longer accepts.
func (s *Service) DeleteExpiredSessions(ctx context.Context) (int64, error) {
	now := s.now()
	return s.repo.DeleteExpiredSessions(ctx, now, now.Add(-sessionIdleLimit))
}
