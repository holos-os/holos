// Package config reads the application's configuration from the environment.
//
// Every variable is documented in .env.example. Keep the two in step.
package config

import (
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
	"go.uber.org/zap/zapcore"
)

// Secret is a string that does not appear when it is printed or logged. Convert
// it to a string to use it.
type Secret string

func (Secret) String() string               { return "[redacted]" }
func (Secret) GoString() string             { return "[redacted]" }
func (Secret) MarshalText() ([]byte, error) { return []byte("[redacted]"), nil }

type Config struct {
	// InstanceURL is the public origin. It has no path, query or fragment.
	InstanceURL *url.URL
	HTTPAddr    string
	// TrustedProxies are the peers whose X-Forwarded-For header is believed.
	TrustedProxies []netip.Prefix
	DatabaseURL    Secret
	// BootstrapToken may be empty or too short here. That only matters while no
	// users exist, which is not known until the database is open.
	BootstrapToken Secret
	OIDC           OIDC
	S3             S3
	Log            Log
	Metrics        Metrics
	// TracesEnabled is set when a standard OTEL_* variable names an endpoint. The
	// OpenTelemetry SDK reads the other OTEL_* variables itself.
	TracesEnabled bool
}

type OIDC struct {
	IssuerURL    string
	ClientID     string
	ClientSecret Secret
	Scopes       []string
}

type S3 struct {
	Endpoint        *url.URL
	Region          string
	Bucket          string
	AccessKeyID     string
	SecretAccessKey Secret
	PathStyle       bool
}

type Log struct {
	Level zapcore.Level
	JSON  bool
}

type Metrics struct {
	Enabled bool
	Addr    string
}

// Load reads and validates the whole configuration. Its error lists every
// problem at once and never includes the value of a secret.
func Load(lookup func(string) (string, bool)) (Config, error) {
	r := reader{lookup: lookup}
	cfg := Config{
		InstanceURL:    r.instanceURL("HOLOS_INSTANCE_URL"),
		HTTPAddr:       r.addr("HOLOS_HTTP_ADDR", ":8080"),
		TrustedProxies: r.prefixes("HOLOS_TRUSTED_PROXIES"),
		DatabaseURL:    r.databaseURL("HOLOS_DATABASE_URL"),
		BootstrapToken: Secret(r.optional("HOLOS_BOOTSTRAP_TOKEN", "")),
		OIDC: OIDC{
			IssuerURL:    r.httpURL("HOLOS_OIDC_ISSUER_URL").String(),
			ClientID:     r.required("HOLOS_OIDC_CLIENT_ID"),
			ClientSecret: Secret(r.required("HOLOS_OIDC_CLIENT_SECRET")),
			Scopes:       r.scopes("HOLOS_OIDC_SCOPES", "openid profile email"),
		},
		S3: S3{
			Endpoint:        r.httpURL("HOLOS_S3_ENDPOINT"),
			Region:          r.required("HOLOS_S3_REGION"),
			Bucket:          r.required("HOLOS_S3_BUCKET"),
			AccessKeyID:     r.required("HOLOS_S3_ACCESS_KEY_ID"),
			SecretAccessKey: Secret(r.required("HOLOS_S3_SECRET_ACCESS_KEY")),
			PathStyle:       r.boolean("HOLOS_S3_PATH_STYLE", true),
		},
		Log: Log{
			Level: r.logLevel("HOLOS_LOG_LEVEL", "info"),
			JSON:  r.oneOf("HOLOS_LOG_FORMAT", "console", "json") == "json",
		},
		Metrics: Metrics{
			Enabled: r.boolean("HOLOS_METRICS_ENABLED", true),
			Addr:    r.addr("HOLOS_METRICS_ADDR", ":9464"),
		},
		TracesEnabled: r.traces(),
	}
	r.resourceAttributes("OTEL_RESOURCE_ATTRIBUTES")
	if len(r.problems) > 0 {
		return Config{}, fmt.Errorf("invalid configuration:\n  - %s", strings.Join(r.problems, "\n  - "))
	}
	return cfg, nil
}

// reader collects problems instead of stopping at the first one.
type reader struct {
	lookup   func(string) (string, bool)
	problems []string
}

func (r *reader) fail(name, format string, args ...any) {
	r.problems = append(r.problems, name+" "+fmt.Sprintf(format, args...))
}

// optional treats an empty variable as unset, which is what Compose produces
// for `NAME: ${NAME:-}`.
func (r *reader) optional(name, fallback string) string {
	if v, _ := r.lookup(name); strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return fallback
}

func (r *reader) required(name string) string {
	v := r.optional(name, "")
	if v == "" {
		r.fail(name, "is required")
	}
	return v
}

func (r *reader) oneOf(name string, allowed ...string) string {
	v := r.optional(name, allowed[0])
	if !slices.Contains(allowed, v) {
		r.fail(name, "must be one of %s, got %q", strings.Join(allowed, ", "), v)
	}
	return v
}

func (r *reader) boolean(name string, fallback bool) bool {
	raw := r.optional(name, strconv.FormatBool(fallback))
	v, err := strconv.ParseBool(raw)
	if err != nil {
		r.fail(name, "must be true or false, got %q", raw)
	}
	return v
}

func (r *reader) logLevel(name, fallback string) zapcore.Level {
	return zapcoreLevels[r.oneOf(name, fallback, "debug", "warn", "error")]
}

var zapcoreLevels = map[string]zapcore.Level{
	"debug": zapcore.DebugLevel,
	"info":  zapcore.InfoLevel,
	"warn":  zapcore.WarnLevel,
	"error": zapcore.ErrorLevel,
}

func (r *reader) addr(name, fallback string) string {
	v := r.optional(name, fallback)
	_, port, err := net.SplitHostPort(v)
	if err == nil {
		_, err = strconv.ParseUint(port, 10, 16)
	}
	if err != nil {
		r.fail(name, `must be a listen address such as ":8080" or "127.0.0.1:8080", got %q`, v)
	}
	return v
}

func (r *reader) prefixes(name string) []netip.Prefix {
	var out []netip.Prefix
	for _, raw := range splitList(r.optional(name, "")) {
		p, err := netip.ParsePrefix(raw)
		if err != nil {
			r.fail(name, `must be a list of CIDR ranges such as "10.0.0.0/8", got %q`, raw)
			continue
		}
		out = append(out, p)
	}
	return out
}

func (r *reader) scopes(name, fallback string) []string {
	v := splitList(r.optional(name, fallback))
	if !slices.Contains(v, "openid") {
		r.fail(name, `must include "openid"`)
	}
	return v
}

// httpURL always returns a URL so that callers need no nil check before Load
// has reported the problem.
func (r *reader) httpURL(name string) *url.URL {
	v := r.required(name)
	if v == "" {
		return &url.URL{}
	}
	return r.parseHTTPURL(name, v)
}

func (r *reader) parseHTTPURL(name, v string) *url.URL {
	u, err := url.Parse(v)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil {
		// The value is left out because it could contain credentials.
		r.fail(name, "must be an http or https URL without credentials")
		return &url.URL{}
	}
	return u
}

func (r *reader) instanceURL(name string) *url.URL {
	u := r.httpURL(name)
	if u.Host == "" {
		return u
	}
	if strings.Trim(u.Path, "/") != "" || u.RawQuery != "" || u.Fragment != "" {
		r.fail(name, `must be an origin such as "https://holos.example.com", without a path`)
	}
	if u.Scheme != "https" && !isLoopback(u.Hostname()) {
		r.fail(name, "must use https unless the host is localhost")
	}
	return &url.URL{Scheme: u.Scheme, Host: u.Host}
}

func isLoopback(host string) bool {
	if host == "localhost" {
		return true
	}
	ip, err := netip.ParseAddr(host)
	return err == nil && ip.IsLoopback()
}

func (r *reader) databaseURL(name string) Secret {
	v := r.required(name)
	if v == "" {
		return ""
	}
	if _, err := pgxpool.ParseConfig(v); err != nil {
		r.fail(name, `must be a PostgreSQL URL such as "postgres://user:password@host:5432/holos"`)
	}
	return Secret(v)
}

// resourceAttributes checks what the OpenTelemetry SDK would refuse without
// naming the variable.
func (r *reader) resourceAttributes(name string) {
	v := r.optional(name, "")
	if v == "" {
		return
	}
	for pair := range strings.SplitSeq(v, ",") {
		if !strings.Contains(pair, "=") {
			r.fail(name, `must be a list such as "key1=value1,key2=value2"`)
			return
		}
	}
}

func (r *reader) traces() bool {
	enabled := false
	for _, name := range []string{"OTEL_EXPORTER_OTLP_ENDPOINT", "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT"} {
		if v := r.optional(name, ""); v != "" {
			r.parseHTTPURL(name, v)
			enabled = true
		}
	}
	if !enabled {
		return false
	}
	for _, name := range []string{"OTEL_EXPORTER_OTLP_PROTOCOL", "OTEL_EXPORTER_OTLP_TRACES_PROTOCOL"} {
		if v := r.optional(name, "http/protobuf"); v != "http/protobuf" {
			r.fail(name, `must be "http/protobuf", the only supported protocol, got %q`, v)
		}
	}
	return true
}

// splitList accepts spaces and commas, since both are common for these values.
func splitList(s string) []string {
	return strings.FieldsFunc(s, func(c rune) bool { return c == ',' || c == ' ' })
}
