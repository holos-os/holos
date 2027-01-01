package transport

import (
	"net/http"
	"net/netip"
	"slices"
	"strings"
)

// clientIP returns the address of the browser, or an invalid one if it is
// unknown. Each proxy appends the peer it saw to X-Forwarded-For, so the header
// is only as good as the proxies at its right-hand end. Everything to the left
// of the first untrusted address could be made up.
func clientIP(r *http.Request, trusted []netip.Prefix) netip.Addr {
	client := parseIP(r.RemoteAddr)
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for _, hop := range slices.Backward(hops) {
		isProxy := slices.ContainsFunc(trusted, func(p netip.Prefix) bool { return p.Contains(client) })
		if !isProxy {
			break
		}
		next := parseIP(strings.TrimSpace(hop))
		if !next.IsValid() {
			break
		}
		client = next
	}
	return client
}

// parseIP accepts an address with or without a port.
func parseIP(s string) netip.Addr {
	addr, err := netip.ParseAddr(s)
	if err != nil {
		withPort, _ := netip.ParseAddrPort(s)
		addr = withPort.Addr()
	}
	return addr.Unmap().WithZone("")
}
