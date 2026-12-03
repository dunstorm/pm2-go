# Contributing to PM2-GO

Thanks for your interest in contributing to **PM2-GO**! Bug reports, benchmark findings, documentation improvements, and pull requests are all welcome.

## Development Setup

Requirements:

- Go 1.25+
- Linux or macOS
- Docker (optional, for containerized E2E tests and PM2 benchmarks)

```sh
git clone https://github.com/dunstorm/pm2-go.git
cd pm2-go
make build
make test
```

## Running Tests & Checks

```sh
# Unit tests
make test

# Local end-to-end CLI & web dashboard tests
make test/e2e

# Containerized end-to-end checks
make test/e2e/docker

# Security vulnerability scan
go run golang.org/x/vuln/cmd/govulncheck@latest ./...
```

## Developing the Web Dashboard

The web dashboard assets live in `internal/web/assets/`. You can iterate on HTML, CSS, and JavaScript with automatic browser reloads:

```sh
PM2_GO_WEB_TOKEN=dev-token make web/dev
```

## Pull Request Guidelines

1. Keep PRs focused on a single bug fix or feature.
2. Add or update unit/E2E tests for behavior changes.
3. Run `make test` and `make test/e2e` before opening a PR.
4. Update `README.md` if you add or change user-facing flags, commands, or ecosystem fields.
