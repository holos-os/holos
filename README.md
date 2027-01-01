# Holos

Holos is a self-hosted personal Life OS. It brings the information that matters to you into one place, on a server that you control. Instances are independent and never talk to each other.

Holos is in early development and has no release yet.

It runs as a single container and needs PostgreSQL, S3-compatible object storage and an OpenID Connect provider. All settings are environment variables, described in [.env.example](.env.example).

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

## Licence

[MIT](LICENSE)
