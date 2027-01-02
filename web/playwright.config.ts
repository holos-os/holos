import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const url = "http://localhost:18080";

// The settings of `task dev`, with the addresses from deploy/e2e/compose.yaml.
const serverEnv = {
  ...parseEnv(readFileSync(new URL("../deploy/dev/holos.env", import.meta.url), "utf8")),
  HOLOS_INSTANCE_URL: url,
  HOLOS_HTTP_ADDR: "127.0.0.1:18080",
  HOLOS_METRICS_ADDR: "127.0.0.1:19464",
  HOLOS_DATABASE_URL: "postgres://holos:holos@127.0.0.1:15432/holos?sslmode=disable",
  HOLOS_OIDC_ISSUER_URL: "http://localhost:15556/dex",
  HOLOS_S3_ENDPOINT: "http://127.0.0.1:13900",
};

// Run with `task e2e`, which builds the server and starts what it depends on.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  // All tests share one server and one user.
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: url,
    locale: "en-GB",
    timezoneId: "Europe/London",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    // An instance can be set up only once, so this runs first. If it fails, the
    // others are skipped.
    { name: "setup", testMatch: "setup.spec.ts" },
    { name: "app", testIgnore: "setup.spec.ts", dependencies: ["setup"] },
  ],
  webServer: {
    // The log is uploaded with the report. It is printed if the server fails.
    command:
      "mkdir -p test-results && ../build/holos >test-results/server.log 2>&1 || cat test-results/server.log >&2",
    env: serverEnv,
    url: `${url}/readyz`,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
  },
});
