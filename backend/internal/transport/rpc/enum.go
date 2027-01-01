package rpc

// enum translates between the values of a proto enum and the domain's own.
type enum[P, D comparable] struct {
	domain map[P]D
	proto  map[D]P
}

func newEnum[P, D comparable](domain map[P]D) enum[P, D] {
	proto := make(map[D]P, len(domain))
	for p, d := range domain {
		proto[d] = p
	}
	return enum[P, D]{domain: domain, proto: proto}
}

// optional translates a field that may be unset. Validation has already refused
// values that the enum does not define.
func (e enum[P, D]) optional(p *P) *D {
	if p == nil {
		return nil
	}
	return new(e.domain[*p])
}
