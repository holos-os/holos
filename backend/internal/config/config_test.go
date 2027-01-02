package config_test

import (
	"fmt"
	"maps"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/holos-os/holos/backend/internal/config"
)

func valid() map[string]string {
	return map[string]string{
		"HOLOS_INSTANCE_URL":         "https://holos.example.com",
		"HOLOS_DATABASE_URL":         "postgres://holos:db-secret@db:5432/holos",
		"HOLOS_OIDC_ISSUER_URL":      "https://id.example.com",
		"HOLOS_OIDC_CLIENT_ID":       "holos",
		"HOLOS_OIDC_CLIENT_SECRET":   "oidc-secret",
		"HOLOS_S3_ENDPOINT":          "https://s3.example.com",
		"HOLOS_S3_REGION":            "auto",
		"HOLOS_S3_BUCKET":            "holos",
		"HOLOS_S3_ACCESS_KEY_ID":     "key",
		"HOLOS_S3_SECRET_ACCESS_KEY": "s3-secret",
	}
}

func load(env map[string]string) (config.Config, error) {
	return config.Load(func(name string) (string, bool) { v, ok := env[name]; return v, ok })
}

func TestLoadDefaults(t *testing.T) {
	cfg, err := load(valid())
	if err != nil {
		t.Fatal(err)
	}
	if cfg.HTTPAddr != ":8080" || cfg.Metrics.Addr != ":9464" || !cfg.Metrics.Enabled || cfg.Log.JSON || cfg.TracesEnabled {
		t.Errorf("unexpected defaults: %+v", cfg)
	}
	if out := fmt.Sprintf("%v %+v %#v", cfg, cfg, cfg); strings.Contains(out, "-secret") {
		t.Errorf("printing the config reveals a secret: %s", out)
	}
}

func TestLoadReportsEveryProblem(t *testing.T) {
	env := valid()
	env["HOLOS_INSTANCE_URL"] = "http://holos.example.com/app"
	env["HOLOS_DATABASE_URL"] = "postgres://holos:db-secret@db:not-a-port/holos"
	env["HOLOS_LOG_LEVEL"] = "loud"
	env["HOLOS_TRUSTED_PROXIES"] = "10.0.0.0/8, nonsense"
	env["HOLOS_OIDC_SCOPES"] = "profile"
	env["OTEL_EXPORTER_OTLP_ENDPOINT"] = "collector:4317"
	env["OTEL_EXPORTER_OTLP_TRACES_ENDPOINT"] = "10.0.0.1:4317"
	env["OTEL_RESOURCE_ATTRIBUTES"] = "deployment.environment=home,nonsense"
	env["OTEL_EXPORTER_OTLP_PROTOCOL"] = "grpc"
	delete(env, "HOLOS_S3_BUCKET")

	_, err := load(env)
	if err == nil {
		t.Fatal("expected an error")
	}
	for _, want := range []string{
		"HOLOS_INSTANCE_URL must be an origin",
		"HOLOS_INSTANCE_URL must use https",
		"HOLOS_DATABASE_URL must be a PostgreSQL URL",
		"HOLOS_LOG_LEVEL must be one of",
		`got "nonsense"`,
		"HOLOS_OIDC_SCOPES must include",
		"OTEL_EXPORTER_OTLP_ENDPOINT must be an http or https URL",
		"OTEL_EXPORTER_OTLP_TRACES_ENDPOINT must be an http or https URL",
		"OTEL_EXPORTER_OTLP_PROTOCOL must be",
		"OTEL_RESOURCE_ATTRIBUTES must be a list",
		"HOLOS_S3_BUCKET is required",
	} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("missing %q in:\n%v", want, err)
		}
	}
	if strings.Contains(err.Error(), "-secret") {
		t.Errorf("error reveals a secret:\n%v", err)
	}
}

func TestInstanceURLMayBeHTTPOnLoopback(t *testing.T) {
	for _, origin := range []string{"http://localhost:5173", "http://127.0.0.1:8080", "http://[::1]:8080"} {
		env := valid()
		env["HOLOS_INSTANCE_URL"] = origin + "/"
		cfg, err := load(env)
		if err != nil {
			t.Errorf("%s: %v", origin, err)
		} else if got := cfg.InstanceURL.String(); got != origin {
			t.Errorf("got %q, want %q", got, origin)
		}
	}
}

func TestEveryVariableIsDocumented(t *testing.T) {
	read := map[string]bool{}
	env := valid()
	env["OTEL_EXPORTER_OTLP_ENDPOINT"] = "http://collector:4318"
	env["OTEL_RESOURCE_ATTRIBUTES"] = "deployment.environment=home,team="
	if _, err := config.Load(func(name string) (string, bool) { read[name] = true; return env[name], true }); err != nil {
		t.Fatal(err)
	}

	example, err := os.ReadFile("../../../.env.example")
	if err != nil {
		t.Fatal(err)
	}
	documented := map[string]bool{}
	for _, m := range regexp.MustCompile(`(?m)^#? ?([A-Z][A-Z0-9_]+)=`).FindAllStringSubmatch(string(example), -1) {
		documented[m[1]] = true
	}

	for _, name := range slices.Sorted(maps.Keys(read)) {
		if !documented[name] {
			t.Errorf("%s is missing from .env.example", name)
		}
	}
	for _, name := range slices.Sorted(maps.Keys(documented)) {
		if !read[name] && strings.HasPrefix(name, "HOLOS_") {
			t.Errorf("%s is in .env.example but nothing reads it", name)
		}
	}
}
