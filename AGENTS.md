# Working on Holos

Holos is a self-hosted personal Life OS: a Go server with an embedded React app, built on Connect RPC and PostgreSQL.

## Commands

| Command            | Purpose                                                                     |
| ------------------ | --------------------------------------------------------------------------- |
| `task setup`       | Install dependencies and build the pinned tools                             |
| `task dev`         | Run everything with hot reload at http://localhost:5173. Ctrl-C stops it    |
| `task dev:services`| Start only PostgreSQL, Garage and Dex                                       |
| `task dev:down`    | Stop those services and keep their data                                     |
| `task gen`         | Regenerate code after changing protos, SQL or routes                        |
| `task check`       | Every fast check. It must pass before work is complete. Needs Docker        |
| `task e2e`         | End-to-end tests against the built server. Needs Docker                     |
| `task db:reset`    | Recreate the development database. Restart `task dev` afterwards            |
| `task build`       | Build `build/holos`, the server with the web app inside it                  |
| `task image`       | Build the container image and load it into Docker                           |

Run `pnpm` from inside `web/`, because that is where its version is pinned. Run a single Go tool from `backend/` with `go tool -modfile=tools/tools.mod <buf|sqlc|ko|air>` or `go tool -modfile=tools/golangci-lint.mod golangci-lint`.

Development uses these ports, all on loopback: Vite 5173, server 8080, metrics 9464, PostgreSQL 54329, Garage 3900, Dex 5556.

## Layout

```text
proto/holos/<area>/v1/        API contracts
backend/cmd/holos/            entry point
backend/gen/                  generated from protos
backend/internal/app/         Fx wiring, and nothing else uses Fx
backend/internal/cleanup/     deletes expired data every few minutes
backend/internal/config/      environment variables
backend/internal/domain/<x>/  logic, the interfaces it needs, and its errors
backend/internal/oidc/        implements auth.Provider with OpenID Connect
  oidctest/                   an identity provider for tests
backend/internal/pgdb/        implements domain interfaces with PostgreSQL
  migrations/ queries/        handwritten SQL
  dbgen/                      generated from the SQL by sqlc
  pgtest/                     a migrated database for each test
backend/internal/telemetry/   logs, metrics and traces
backend/internal/transport/   HTTP routes, sign-in redirects, security headers and CSRF protection
  cookies/                    every cookie that the server sets
  rpc/                        Connect handlers and interceptors
  web/                        serves the embedded web app
backend/tools/                pinned Go tools
web/e2e/                      end-to-end tests
web/src/gen/                  generated from protos
web/src/routes/               pages, one file per route
web/src/features/<x>/         what a page is made of
web/src/components/           shared between features
  shell/                      navigation, account menu and connection banner
  ui/                         controls, based on shadcn/ui and Base UI
web/src/lib/                  logic and hooks without markup
deploy/compose.yaml           example for operators
deploy/dev/                   services and settings for `task dev`
deploy/e2e/                   what `task e2e` changes about them
.github/                      workflows, and the script that chooses image tags
```

Dependencies point inwards: transport and pgdb know the domain, and the domain knows neither of them nor the generated code. The linter enforces this.

Never edit generated code. It is committed, and `task check` fails when it is stale.

## Adding an RPC

1. Define it in `proto/holos/<area>/v1/`. Give it a comment, protovalidate rules and a permission rule. Add `option idempotency_level = NO_SIDE_EFFECTS` only if it reads and never writes, because that also allows GET.
2. Run `task gen`.
3. Write the logic in `internal/domain/<area>`: a `Service` built by `NewService`, and a `Repository` interface with only what the service uses.
4. Implement the interface in `internal/pgdb/<area>.go` with queries from `internal/pgdb/queries/`.
5. Write the handler in `internal/transport/rpc/<area>.go`. It translates messages and calls the service.
6. Register the handler in `rpc.NewServer` and add the constructors to `internal/app/app.go`.

`GetAppState` is a complete example, from `proto/holos/app/v1/app.proto` to `internal/pgdb/setup.go`.

## Permissions

Every RPC declares who may call it:

```proto
option (holos.authz.v1.rule) = {permission: PERMISSION_DASHBOARD_READ};
option (holos.authz.v1.rule) = {public: true};
```

The server refuses methods without a rule, and a test fails for them. Instance administrators hold every permission. Everyone else holds the personal ones, which only reach their own data.

To add a permission, add it to `proto/holos/authz/v1/authz.proto`, to `internal/domain/authz` and to the map in `internal/transport/rpc/auth.go`.

A permission says what somebody may do, not whose data they may touch. Domain methods that handle user-owned data take the user's ID as an argument, and every query on that data filters by it. Handlers get the ID from `principalFrom(ctx)`.

## Signing in

Send the browser to `/auth/login?return_to=<path>`. It goes to the identity provider, comes back to `/auth/callback` with a session and continues at that path. `return_to` is optional, and anything that is not a path within the web app, or is longer than 512 bytes, becomes `/`. `SetupService.BeginSetup` returns the URL for the first sign-in instead, which ends at `/`.

A failed sign-in ends at `/login?error=<code>`. These codes must not change:

| Code                   | Meaning                                                                  |
| ---------------------- | ------------------------------------------------------------------------ |
| `not_registered`       | The person has no account on this instance                               |
| `expired`              | The sign-in took too long, was already used or began in another browser  |
| `provider_unavailable` | The identity provider cannot be reached or is not working                |
| `setup_closed`         | Somebody else became the first user in the meantime                      |
| `failed`               | Anything else, such as cancelling at the provider. The log has the cause |

Sessions end after 3 days without use, after 30 days in any case, and at sign-out. Every sign-in starts a new one.

## Errors

Return a `fault.Error` when the caller should learn what went wrong. Declare it as a package variable, such as `auth.ErrNoSession`. Its message is shown to users, and wrapping it with `fmt.Errorf` adds context that is only logged. Any other error becomes "Something went wrong." and is logged with its trace ID.

## Database

Until the first release there is one migration, `00001_initial.sql`. Edit it in place, then run `task gen` and `task db:reset`. Migrations run when the server starts. Until they finish, `transport.Gate` answers `/healthz` with 200 and everything else with 503. The server refuses to start if the schema is newer than it knows.

Queries take the current time as an argument, so that tests can choose it. Domain code gets the time from an injected `clock.Clock`. For several statements that belong together, use one repository method that wraps them in `pgx.BeginFunc`.

## Web

- `web/src/lib/app-state.ts` loads the app state before the first render. Routes read it from `context.appState`.
- Call RPCs with the hooks from `@connectrpc/connect-query` and the generated service descriptors.
- Add a component with `pnpm exec shadcn add <name>`, then make it use the tokens and controls below.
- Pages that need a session live in `web/src/routes/_app/` and render a `Page`, which sets the heading, width and browser title. Navigating moves focus to its `h1`.
- To give a module sub-pages, render a `Section` with their tabs in its route and put the pages in a folder beside it, as `people.tsx` does. Each still renders a `Page`, which then only sets the browser title.
- List a new module in `web/src/lib/modules.ts`, and set `available` once it works.
- Put what an RPC returned into the app state with `useUpdateAppState`, and await it. The theme, the accent, redirects and the end of a session all follow from it.
- To show a change before it is saved, read it from the pending mutation, as `useAppearance` does. The app state holds only what the server has accepted, so a failure needs no undoing.
- The server owns `/api`, `/auth`, `/healthz` and `/readyz`. Every other path is a page.
- The theme and the accent belong to the user and are saved with `useSaveAppearance`. Without a session, pages use the default accent and the system's theme. `useSignOut` removes what the browser remembers.
- The content security policy allows only same-origin resources and no inline scripts. Vite does not apply it, so check with `task build`. `web/public/theme.js` is a file of its own for that reason: it applies the remembered theme before the first paint.

### Design

- `web/src/styles.css` defines every token. Colours use `light-dark()`, so use tokens instead of `dark:`. Body text is `text-sm`.
- Controls and menu rows are `h-control` or `min-h-control` tall: 32px with a mouse, 44px by touch.
- The accent is for the main action, the selection, focus and the current time. Use `primary` for fills, `primary-text` for text and icons, and `primary-soft` behind a selection. `lib/accent.ts` keeps them legible for any colour. Pass stored colours, such as an event's, through `visibleColor`.
- Lists are rows between hairlines, not cards. Floating things have a border and a shadow.
- Use `EmptyState`, `LoadError` and `Alert` for states, and `toast` only for the failure of an action that has no place on the page.
- Format dates and times with `lib/datetime.ts`. Keep all-day dates as `IsoDate` strings. Turning one into a `Date` can move it to another day.
- Use transitions of 200ms or less, and only to show a change of state. Nothing animates when it is opened from the keyboard.

## Tests

- `pgtest.New(t)` returns a pool on a fresh, migrated database. Call `t.Parallel()` in tests that use it.
- `internal/app` tests run the whole server with a fake identity provider and a clock that the test moves.
- Handler tests call the real interceptors through `connectinprocess`, as `internal/transport/rpc/rpc_test.go` does.
- `renderApp` in `web/src/test/render-app.tsx` renders the whole app with fake services, and `fixtures.ts` has app states for it.
- Add a regression test with every bug fix.

### End-to-end tests

`task e2e` builds the server and runs Playwright against it, with PostgreSQL, Garage and Dex in containers of their own. Every run starts with an empty database and removes the containers afterwards. It can run beside `task dev`, but not twice at once. It uses these ports on loopback: server 18080, metrics 19464, PostgreSQL 15432, Garage 13900, Dex 15556.

Arguments after `--` go to Playwright:

```sh
task e2e -- session.spec.ts   # one file, after setup
task e2e -- -g "signing out"  # tests by name
task e2e -- --ui              # pick tests and watch them. Run setup first, once
task e2e -- --debug           # with the inspector and a visible browser
```

After a failure, `pnpm exec playwright show-report` in `web/` shows a trace of each failed test, with the page at every step. The server's log is `web/test-results/server.log`.

- `setup.spec.ts` sets up the instance and runs before every other file, also when you choose only one. It can happen once per database, so extend its journey instead of adding another.
- All other tests share that instance and its owner, one after another. Do not rely on their order: each signs in by itself and sets what it depends on, such as with `saveTheme`.
- Import `test` from `web/e2e/test.ts`. It fails a test for any error in the browser's console, which includes violations of the content security policy. Use its `openBrowser` for a second browser.
- A test of the browser's Back button to a page outside the app's own navigation needs `test.use(withBackForwardCache)`, as in `back-forward-cache.spec.ts`. The cache is off everywhere else.
- Test journeys that need the whole system here, and everything else closer to the code.
- Find elements by role or label, and wait with assertions such as `toBeVisible`, never for a fixed time. Call `expectAccessible` on every new page, in both themes.

## Conventions

- Write British English in documentation and in the interface. Code follows its ecosystem, so identifiers use `color`.
- Comment only what the code cannot say.
- Documentation describes how things are now, not how they came to be.
- Pin every dependency to an exact version, and images to a digest as well.
- Document each new environment variable in `.env.example`. A test compares the two.
- Use conventional commit messages. Branch from `dev` and open pull requests against it.
