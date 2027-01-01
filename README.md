# Holos

Holos is a self-hosted personal Life OS. It brings the information that matters to you into one place, on a server that you control. Instances are independent and never talk to each other.

Holos is in early development. It has no release and no published container image yet, and its features, such as people and a calendar, are still to be built.

## Requirements

Holos runs as one container, for `linux/amd64` or `linux/arm64`. It needs:

- PostgreSQL 18
- S3-compatible object storage, with a bucket that already exists
- An OpenID Connect provider. Register a confidential client whose redirect URL is the address of your instance followed by `/auth/callback`

## Install

[deploy/compose.yaml](deploy/compose.yaml) runs Holos and PostgreSQL with Docker Compose. You supply the object storage and the OpenID Connect provider.

1. Build the image. This needs the [development tools](#development).

   ```sh
   task setup
   task image
   ```

2. Create the configuration.

   ```sh
   cp .env.example deploy/.env
   ```

   Fill in every variable that is marked as required, except `HOLOS_DATABASE_URL`, which `compose.yaml` sets for you. Then add a `POSTGRES_PASSWORD` of your choice. Put single quotes around values that contain `$` or `#`.

3. Start it.

   ```sh
   docker compose --file deploy/compose.yaml up --detach
   ```

Holos listens on port 8080 of the host's loopback interface. `/healthz` tells whether the process is alive, and `/readyz` whether it can serve requests.

The container runs as user 65532, needs no capabilities and writes nothing to its filesystem, so you can make that read-only. Prometheus metrics are on port 9464 without authentication, so the example does not publish it.

## Configuration

All settings are environment variables. [.env.example](.env.example) describes each one, with its default and whether it is required. Holos checks them when it starts and lists every problem at once.

## Upgrade

Replace the container with one from a newer image. Holos migrates the database when it starts. Until that is done, `/healthz` succeeds and every other path answers with status 503. If a migration fails, it logs the error and exits.

Holos refuses to start when the database was migrated by a newer version, so you cannot go back to an older image afterwards. Until the first release, the database schema can also change without a migration, and then you have to start again with an empty database.

## Development

You need Go, pnpm, Docker with Compose, and [Task](https://taskfile.dev). The right versions of Node.js and every other tool are fetched for you.

```sh
task setup   # install dependencies
task dev     # run everything with hot reload
task check   # run every fast check
```

`task dev` serves the app at http://localhost:5173. Sign in with one of these accounts, which exist only on your machine:

| Email                  | Password   | Purpose                                        |
| ---------------------- | ---------- | ---------------------------------------------- |
| `owner@example.com`    | `password` | Becomes the administrator during initial setup |
| `stranger@example.com` | `password` | Shows what an unregistered person sees         |

The bootstrap token for initial setup is `holos-dev-only-bootstrap-token-0001`.

Use Chromium or Firefox. Safari does not accept secure cookies from `http://localhost`, so you cannot sign in with it during development.

[AGENTS.md](AGENTS.md) explains the architecture and conventions.

## Releases

Publishing a GitHub release builds the image for both architectures and pushes it to `ghcr.io/holos-os/holos`. The release's tag must be a semantic version with a leading `v`, such as `v1.2.3` or `v1.3.0-rc.1`.

| Image tag       | Points to                                 |
| --------------- | ----------------------------------------- |
| `v1.2.3`        | That release                              |
| `v1.2`          | The highest `v1.2.x` release              |
| `v1`            | The highest `v1.x.x` release              |
| The commit hash | The latest release built from that commit |

`v1` and `v1.2` never move backwards. If `v1.3.0` exists, publishing the fix `v1.2.4` moves `v1.2` but leaves `v1` alone. Pre-releases move neither. A release is a pre-release if its version has a suffix or if it is marked as one on GitHub. Removing that mark from a version without a suffix builds the image again and moves the tags like any other release.

## Licence

[MIT](LICENSE)
