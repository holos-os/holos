// Package auth decides who the caller is.
package auth

import (
	"context"
	"slices"

	"github.com/google/uuid"

	"github.com/holos-os/holos/backend/internal/domain/authz"
	"github.com/holos-os/holos/backend/internal/domain/fault"
)

// ErrNoSession means the session token is unknown or has expired.
var ErrNoSession = fault.New(fault.Unauthenticated, "You are not signed in.")

// Principal is the signed-in user behind a request.
type Principal struct {
	UserID          uuid.UUID
	SessionID       uuid.UUID
	IsInstanceAdmin bool
}

func (p Principal) Permissions() []authz.Permission { return authz.Granted(p.IsInstanceAdmin) }

func (p Principal) Can(permission authz.Permission) bool {
	return slices.Contains(p.Permissions(), permission)
}

type Service struct{}

func NewService() *Service { return &Service{} }

// Authenticate returns the user that a session token belongs to, or
// ErrNoSession. Sessions do not exist yet, so it refuses every token.
func (*Service) Authenticate(context.Context, string) (Principal, error) {
	return Principal{}, ErrNoSession
}
