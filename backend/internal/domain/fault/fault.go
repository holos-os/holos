// Package fault defines the errors that domain code returns on purpose. The
// transport layer maps each kind to a status and shows the message to the
// caller. Every other error is treated as internal and hidden.
package fault

type Kind int

const (
	// Invalid means the input can never be accepted.
	Invalid Kind = iota + 1
	// Unauthenticated means the caller is not signed in.
	Unauthenticated
	// PermissionDenied means the caller may not do this.
	PermissionDenied
	// NotFound means the thing does not exist, or belongs to somebody else.
	NotFound
	// AlreadyExists means a uniqueness rule would be broken.
	AlreadyExists
	// FailedPrecondition means the input is fine but the current state is not.
	FailedPrecondition
	// Unavailable means something Holos depends on is down. Trying again later
	// may help.
	Unavailable
)

// Error is safe to show to the caller. Declare each one as a package variable,
// so that code can compare with errors.Is, and wrap it to add private context.
type Error struct {
	Kind    Kind
	Message string
}

func New(kind Kind, message string) *Error { return &Error{Kind: kind, Message: message} }

func (e *Error) Error() string { return e.Message }
