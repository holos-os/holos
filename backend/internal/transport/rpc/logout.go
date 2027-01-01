package rpc

import (
	"context"

	authv1 "github.com/holos-os/holos/backend/gen/holos/auth/v1"
	"github.com/holos-os/holos/backend/gen/holos/auth/v1/authv1connect"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/transport/cookies"
)

type AuthHandler struct{ auth *auth.Service }

var _ authv1connect.AuthServiceHandler = (*AuthHandler)(nil)

func NewAuthHandler(service *auth.Service) *AuthHandler { return &AuthHandler{auth: service} }

func (h *AuthHandler) Logout(ctx context.Context, _ *authv1.LogoutRequest) (*authv1.LogoutResponse, error) {
	if token := sessionToken(ctx); token != "" {
		if err := h.auth.Logout(ctx, token); err != nil {
			return nil, err
		}
	}
	setCookie(ctx, cookies.ClearSession())
	return &authv1.LogoutResponse{}, nil
}
