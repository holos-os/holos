package transport

import (
	"net/http"
	"net/netip"
	"testing"
)

func TestClientIP(t *testing.T) {
	proxies := []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8"), netip.MustParsePrefix("fd00::/8")}
	for _, tt := range []struct {
		name      string
		trusted   []netip.Prefix
		remote    string
		forwarded []string
		want      string
	}{
		{"direct", proxies, "203.0.113.7:1234", nil, "203.0.113.7"},
		{"header from a stranger", proxies, "203.0.113.7:1234", []string{"1.1.1.1"}, "203.0.113.7"},
		{"nothing is trusted by default", nil, "10.0.0.1:1234", []string{"1.1.1.1"}, "10.0.0.1"},
		{"one proxy", proxies, "10.0.0.1:1234", []string{"203.0.113.7"}, "203.0.113.7"},
		{"made-up entry on the left", proxies, "10.0.0.1:1234", []string{"1.1.1.1, 203.0.113.7"}, "203.0.113.7"},
		{"made-up proxy on the left", proxies, "10.0.0.1:1234", []string{"10.9.9.9, 203.0.113.7"}, "203.0.113.7"},
		{"two proxies", proxies, "10.0.0.1:1234", []string{"1.1.1.1, 203.0.113.7, 10.0.0.2"}, "203.0.113.7"},
		{"several headers", proxies, "10.0.0.1:1234", []string{"1.1.1.1", "203.0.113.7", "10.0.0.2"}, "203.0.113.7"},
		{"nonsense stops the walk", proxies, "10.0.0.1:1234", []string{"1.1.1.1, nonsense, 10.0.0.2"}, "10.0.0.2"},
		{"client inside the trusted range", proxies, "10.0.0.1:1234", []string{"10.0.0.3"}, "10.0.0.3"},
		{"proxy without the header", proxies, "10.0.0.1:1234", nil, "10.0.0.1"},
		{"entry with a port", proxies, "10.0.0.1:1234", []string{"203.0.113.7:5678"}, "203.0.113.7"},
		{"IPv6", proxies, "[fd00::1]:1234", []string{"2001:db8::7"}, "2001:db8::7"},
		{"IPv4 on a dual-stack listener", proxies, "[::ffff:10.0.0.1]:1234", []string{"203.0.113.7"}, "203.0.113.7"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			r := &http.Request{RemoteAddr: tt.remote, Header: http.Header{"X-Forwarded-For": tt.forwarded}}
			if got := clientIP(r, tt.trusted); got != netip.MustParseAddr(tt.want) {
				t.Errorf("got %s, want %s", got, tt.want)
			}
		})
	}
	if got := clientIP(&http.Request{RemoteAddr: "@"}, nil); got.IsValid() {
		t.Errorf("unix socket: got %s", got)
	}
}
