// Package oidc signs people in with the configured OpenID Connect provider.
package oidc

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"go.uber.org/zap"
	"golang.org/x/oauth2"

	"github.com/holos-os/holos/backend/internal/config"
	"github.com/holos-os/holos/backend/internal/domain/auth"
	"github.com/holos-os/holos/backend/internal/domain/clock"
)

const (
	// requestTimeout applies to each request to the provider.
	requestTimeout = 10 * time.Second
	// maxResponseSize is far more than a discovery document or key set needs.
	maxResponseSize = 1 << 20
	// maxErrorLength leaves room for a status and the start of a response.
	maxErrorLength = 300
)

type Provider struct {
	cfg         config.OIDC
	redirectURL string
	now         clock.Clock
	log         *zap.Logger
	http        *http.Client
	// discovered is nil until the provider has answered once.
	discovered atomic.Pointer[discovered]
}

type discovered struct {
	*oidc.Provider
	// oauth2 remembers how the provider wants to receive the client secret, so
	// every exchange must use the same one.
	oauth2 *oauth2.Config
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
		http:        &http.Client{Timeout: requestTimeout, Transport: limitedTransport{}},
	}
}

func (p *Provider) AuthorizationURL(ctx context.Context, state, nonce, pkceVerifier string) (string, error) {
	provider, err := p.discover(ctx)
	if err != nil {
		return "", err
	}
	return provider.oauth2.AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(pkceVerifier)), nil
}

func (p *Provider) Exchange(ctx context.Context, code, nonce, pkceVerifier string) (auth.Identity, error) {
	provider, err := p.discover(ctx)
	if err != nil {
		return auth.Identity{}, err
	}
	ctx = oidc.ClientContext(ctx, p.http)

	token, err := provider.oauth2.Exchange(ctx, code, oauth2.VerifierOption(pkceVerifier))
	if err != nil {
		return auth.Identity{}, exchangeError(err)
	}
	raw, ok := token.Extra("id_token").(string)
	if !ok {
		return auth.Identity{}, errors.New("the token response has no ID token")
	}
	idToken, err := provider.VerifierContext(ctx, &oidc.Config{ClientID: p.cfg.ClientID, Now: p.now}).Verify(ctx, raw)
	if err != nil {
		return auth.Identity{}, fmt.Errorf("verify ID token: %w", shortened(err))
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
func (p *Provider) discover(ctx context.Context) (*discovered, error) {
	if provider := p.discovered.Load(); provider != nil {
		return provider, nil
	}
	provider, err := oidc.NewProvider(oidc.ClientContext(ctx, p.http), p.cfg.IssuerURL)
	if err != nil {
		return nil, fmt.Errorf("%w: discover %s: %w", auth.ErrProviderUnavailable, p.cfg.IssuerURL, shortened(err))
	}
	d := &discovered{Provider: provider, oauth2: &oauth2.Config{
		ClientID:     p.cfg.ClientID,
		ClientSecret: string(p.cfg.ClientSecret),
		Endpoint:     provider.Endpoint(),
		RedirectURL:  p.redirectURL,
		Scopes:       p.cfg.Scopes,
	}}
	p.discovered.Store(d)
	return d, nil
}

// limitedTransport cuts off responses that are too long to be genuine. Cutting
// instead of failing keeps the status in the error.
type limitedTransport struct{}

func (limitedTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	response, err := http.DefaultTransport.RoundTrip(r)
	if err != nil {
		return nil, err
	}
	response.Body = struct {
		io.Reader
		io.Closer
	}{io.LimitReader(response.Body, maxResponseSize), response.Body}
	return response, nil
}

// shortened makes an error from go-oidc fit to log. Those contain the whole
// response when it is not what the library expected.
func shortened(err error) error {
	message := err.Error()
	if len(message) <= maxErrorLength {
		return err
	}
	return errors.New(strings.ToValidUTF8(message[:maxErrorLength], "") + "…")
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
func (p *Provider) completeProfile(ctx context.Context, provider *discovered, token *oauth2.Token, subject string, known claims) claims {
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
		p.log.Warn("could not read the profile from the identity provider", zap.Error(shortened(err)))
		return known
	}
	return profile
}
