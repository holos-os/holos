// Package clock lets domain code ask for the time without depending on the
// system clock, so that tests can choose it.
package clock

import "time"

type Clock func() time.Time

// System returns the real time.
func System() Clock { return time.Now }
