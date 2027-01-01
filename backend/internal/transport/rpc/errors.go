package rpc

import (
	"context"
	"errors"
	"fmt"
	"runtime/debug"
	"time"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect/v2"
	"go.opentelemetry.io/otel/trace"
	"go.uber.org/zap"

	"github.com/holos-os/holos/backend/internal/domain/fault"
)

var faultCodes = map[fault.Kind]connect.Code{
	fault.Invalid:            connect.CodeInvalidArgument,
	fault.Unauthenticated:    connect.CodeUnauthenticated,
	fault.PermissionDenied:   connect.CodePermissionDenied,
	fault.NotFound:           connect.CodeNotFound,
	fault.AlreadyExists:      connect.CodeAlreadyExists,
	fault.FailedPrecondition: connect.CodeFailedPrecondition,
	fault.Unavailable:        connect.CodeUnavailable,
}

// errUnreadable stands in for the errors of a decoder, which quote the request
// and with it possibly a secret.
var errUnreadable = fault.New(fault.Invalid, "The request could not be read.")

// errorInterceptor logs each call and decides what the caller learns about a
// failure. It also turns panics into errors.
func errorInterceptor(log *zap.Logger) connect.ServerInterceptor {
	return func(next connect.ServerFunc) connect.ServerFunc {
		return func(ctx context.Context, spec connect.Spec, stream connect.ServerStream) error {
			start := time.Now()
			err := recovered(func() error { return next(ctx, spec, stream) })
			if isUnreadable(err) {
				err = errUnreadable
			}
			public := publicError(err)

			fields := []zap.Field{
				zap.String("procedure", spec.Procedure),
				zap.Duration("duration", time.Since(start)),
				zap.Stringer("trace_id", trace.SpanContextFromContext(ctx).TraceID()),
			}
			switch {
			case public == nil:
				log.Debug("rpc", fields...)
				return nil
			case public.Code() == connect.CodeInternal:
				log.Error("rpc failed", append(fields, zap.Error(err))...)
			default:
				log.Info("rpc refused", append(fields, zap.Stringer("code", public.Code()), zap.Error(err))...)
			}
			return public
		}
	}
}

// isUnreadable reports whether Connect refused a request before validation.
// Connect has no error type for this, but handlers return only fault errors.
func isUnreadable(err error) bool {
	ce, ok := errors.AsType[*connect.Error](err)
	if !ok || ce.Code() != connect.CodeInvalidArgument {
		return false
	}
	_, invalid := errors.AsType[*protovalidate.ValidationError](err)
	return !invalid
}

// publicError returns the error to send, or nil if err is nil. Only errors that
// were written for the caller keep their message.
func publicError(err error) *connect.Error {
	if err == nil {
		return nil
	}
	if f, ok := errors.AsType[*fault.Error](err); ok {
		return connect.NewError(faultCodes[f.Kind], f.Message).WithCause(err)
	}
	if ce, ok := errors.AsType[*connect.Error](err); ok && ce.Code() != connect.CodeInternal && ce.Code() != connect.CodeUnknown {
		return ce
	}
	switch {
	case errors.Is(err, context.Canceled):
		return connect.NewError(connect.CodeCanceled, "The request was cancelled.").WithCause(err)
	case errors.Is(err, context.DeadlineExceeded):
		return connect.NewError(connect.CodeDeadlineExceeded, "The request took too long.").WithCause(err)
	default:
		return connect.NewError(connect.CodeInternal, "Something went wrong.").WithCause(err)
	}
}

func recovered(fn func() error) (err error) {
	defer func() {
		if p := recover(); p != nil {
			err = fmt.Errorf("panic: %v\n%s", p, debug.Stack())
		}
	}()
	return fn()
}
