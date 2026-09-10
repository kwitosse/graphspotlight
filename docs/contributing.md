# Contributing

Graphora is in private, pre-public development. Contributors currently need
repository access and the project's existing maintainer coordination channel.
There is no public issue intake, support SLA, accepted license, or promise that
a contribution will ship in a public release.

## Set up the workspace

Use Node.js 22.13 or newer and pnpm 11.7.0. From the repository checkout:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm typecheck
```

For a focused change, run the nearest tests while iterating. Before requesting
review, run the complete gate:

```bash
pnpm release:check
```

It builds packages, runs unit tests and type checks, checks lint and formatting,
checks generated API docs, builds examples, and runs Playwright browser tests.

## Choose and scope work

Read the repository `AGENTS.md`, then `graph-library/AGENTS.md`. Check
`product/backlog/agent-task-board.md`, the backlog, task plans, specs, and
architecture decisions before changing behavior. Keep implementation in
`graph-library/`; use `product/` for planning and `research/` as evidence.

A focused contribution should include:

- the behavior or documentation change;
- tests that prove material runtime behavior where appropriate;
- a runnable example for a major user-facing feature;
- updated public docs when the API or behavior changes;
- the exact validation commands and results;
- a spec or decision link when the change affects product or architecture.

Do not hand-edit generated API reference pages. Change public package entrypoints
or documentation comments, run `pnpm docs:api`, and verify with
`pnpm docs:api:check`.

## Report bugs and security issues

No public bug or support route is documented yet. Contributors with repository
access should use the established private maintainer channel. Include a minimal
reproduction, expected and actual behavior, browser and operating system, exact
revision, and relevant console output.

Do not disclose a suspected vulnerability, leaked credential, or private
maintainer information in a public issue. Use the private maintainer channel
until maintainers enable and document private vulnerability reporting. There is
currently no security response SLA or bounty program.

Maintainers own merges, release timing, public API direction, license and legal
metadata, npm ownership, publishing policy, and hosted automation permissions.
See [project status](./project-status.html) and [releases](./releases.html) for
the current adoption boundary.

