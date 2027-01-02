package rpc

import (
	"context"
	"net/http"

	"connectrpc.com/connect/v2"

	"github.com/holos-os/holos/backend/internal/transport/cookies"
)

// sessionToken returns an empty string if the request has no session cookie.
func sessionToken(ctx context.Context) string {
	info, ok := connect.CallInfoForServerContext(ctx)
	if !ok {
		return ""
	}
	return cookies.SessionToken(&http.Request{Header: http.Header{"Cookie": info.RequestHeader().Values("Cookie")}})
}

func setCookie(ctx context.Context, cookie *http.Cookie) {
	if info, ok := connect.CallInfoForServerContext(ctx); ok {
		info.ResponseHeader().Add("Set-Cookie", cookie.String())
	}
}
