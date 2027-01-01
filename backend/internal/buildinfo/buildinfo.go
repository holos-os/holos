// Package buildinfo holds facts about this build. The linker sets them with
// -ldflags "-X github.com/holos-os/holos/backend/internal/buildinfo.Version=…".
package buildinfo

var (
	// Version is a semantic version without the leading v, or "dev".
	Version = "dev"
	// Commit is the full Git SHA, or "unknown".
	Commit = "unknown"
	// Date is an RFC 3339 timestamp, or "unknown".
	Date = "unknown"
)
