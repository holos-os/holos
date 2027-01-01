// Package oidc signs people in with the configured OpenID Connect provider.
package oidc

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"net/http"
	"sync/atomic"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"go.uber.org/zap"
	"golang.org/x/oauth2"

	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/clock"
)

// requestTimeout applies to each request to the provider.
const requestTimeout = 10 * time.Second

type Provider struct {
	cfg         config.OIDC
	redirectURL string
	now         clock.Clock
	log         *zap.Logger
	http        *http.Client
	// discovered is nil until the provider has answered once.
	discovered atomic.Pointer[oidc.Provider]
}

var _ auth.Provider = (*Provider)(nil)

// New does not contact the provider. That happens when somebody signs in, so
// Holos starts even if the provider is down.
func New(cfg config.OIDC, redirectURL string, now clock.Clock, log *zap.Logger) *Provider {
	return &Provider{
		cfg:         cfg,
		redirectURL: redirectURL,
		now:         now,
		log:         log,
		http:        &http.Client{Timeout: requestTimeout},
	}
}

func (p *Provider) AuthorizationURL(ctx context.Context, state, nonce, pkceVerifier string) (string, error) {
	provider, err := p.discover(ctx)
	if err != nil {
		return "", err
	}
	return p.oauth2(provider).AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(pkceVerifier)), nil
}

func (p *Provider) Exchange(ctx context.Context, code, nonce, pkceVerifier string) (auth.Identity, error) {
	provider, err := p.discover(ctx)
	if err != nil {
		return auth.Identity{}, err
	}
	ctx = oidc.ClientContext(ctx, p.http)

	token, err := p.oauth2(provider).Exchange(ctx, code, oauth2.VerifierOption(pkceVerifier))
	if err != nil {
		return auth.Identity{}, exchangeError(err)
	}
	raw, ok := token.Extra("id_token").(string)
	if !ok {
		return auth.Identity{}, errors.New("the token response has no ID token")
	}
	idToken, err := provider.VerifierContext(ctx, &oidc.Config{ClientID: p.cfg.ClientID, Now: p.now}).Verify(ctx, raw)
	if err != nil {
		return auth.Identity{}, fmt.Errorf("verify ID token: %w", err)
	}
	if subtle.ConstantTimeCompare([]byte(idToken.Nonce), []byte(nonce)) != 1 {
		return auth.Identity{}, errors.New("the ID token belongs to another sign-in: wrong nonce")
	}

	var profile claims
	if err := idToken.Claims(&profile); err != nil {
		return auth.Identity{}, fmt.Errorf("read ID token: %w", err)
	}
	if profile.displayName() == "" || profile.Email == "" {
		profile = p.completeProfile(ctx, provider, token, idToken.Subject, profile)
	}
	return auth.Identity{
		Issuer:  idToken.Issuer,
		Subject: idToken.Subject,
		Name:    profile.displayName(),
		Email:   profile.Email,
	}, nil
}

// discover reads the provider's configuration once. Until that works, every
// call tries again.
func (p *Provider) discover(ctx context.Context) (*oidc.Provider, error) {
	if provider := p.discovered.Load(); provider != nil {
		return provider, nil
	}
	provider, err := oidc.NewProvider(oidc.ClientContext(ctx, p.http), p.cfg.IssuerURL)
	if err != nil {
		return nil, fmt.Errorf("%w: discover %s: %w", auth.ErrProviderUnavailable, p.cfg.IssuerURL, err)
	}
	p.discovered.Store(provider)
	return provider, nil
}

func (p *Provider) oauth2(provider *oidc.Provider) *oauth2.Config {
	return &oauth2.Config{
		ClientID:     p.cfg.ClientID,
		ClientSecret: string(p.cfg.ClientSecret),
		Endpoint:     provider.Endpoint(),
		RedirectURL:  p.redirectURL,
		Scopes:       p.cfg.Scopes,
	}
}

// exchangeError separates a provider that is down from one that said no. It
// keeps only the error code of a response, because the body could hold anything.
func exchangeError(err error) error {
	response, ok := errors.AsType[*oauth2.RetrieveError](err)
	if !ok {
		return fmt.Errorf("%w: exchange code: %w", auth.ErrProviderUnavailable, err)
	}
	status := response.Response.StatusCode
	if status >= http.StatusInternalServerError {
		return fmt.Errorf("%w: exchange code: status %d", auth.ErrProviderUnavailable, status)
	}
	return fmt.Errorf("exchange code: status %d, error %q", status, response.ErrorCode)
}

// claims are the parts of a profile that Holos shows.
type claims struct {
	Name              string `json:"name"`
	PreferredUsername string `json:"preferred_username"`
	Email             string `json:"email"`
}

func (c claims) displayName() string {
	if c.Name != "" {
		return c.Name
	}
	return c.PreferredUsername
}

// completeProfile asks the userinfo endpoint, because many providers leave the
// profile out of the ID token. A name is not worth refusing a sign-in for, so a
// failure is only logged.
func (p *Provider) completeProfile(ctx context.Context, provider *oidc.Provider, token *oauth2.Token, subject string, known claims) claims {
	if provider.UserInfoEndpoint() == "" {
		return known
	}
	info, err := provider.UserInfo(ctx, oauth2.StaticTokenSource(token))
	if err == nil && info.Subject != subject {
		err = errors.New("the response is about somebody else")
	}
	profile := known
	if err == nil {
		err = info.Claims(&profile)
	}
	if err != nil {
		p.log.Warn("could not read the profile from the identity provider", zap.Error(err))
		return known
	}
	return profile
}
