package auth

import (
	"strings"
	"testing"
)

func TestSafeReturnPath(t *testing.T) {
	for _, safe := range []string{
		"/", "/people", "/people/42?tab=notes&x=//y", "/calendar?from=https://example.com", "/authors", "/%2F/evil.example",
	} {
		if got := safeReturnPath(safe); got != safe {
			t.Errorf("%q became %q", safe, got)
		}
	}
	for _, unsafe := range []string{
		"", "people", "https://evil.example", "//evil.example", "///evil.example", `/\evil.example`, `\/evil.example`,
		"/\t/evil.example", "/\n/evil.example", "javascript:alert(1)", "https:evil.example", "/%zz", "/people?x=\xff",
		"/auth/login", "/auth", "/x/../auth/login", "/api/holos.app.v1.AppService/GetAppState",
		"/" + strings.Repeat("x", maxReturnPathLength),
	} {
		if got := safeReturnPath(unsafe); got != "/" {
			t.Errorf("%q became %q", unsafe, got)
		}
	}
}
