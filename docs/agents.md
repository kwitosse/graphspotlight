---
search: false
---

# Agent discovery index

Entry points for coding agents that work with installed GraphSpotlight packages.
Use this to find the starter, the contracts and the matching documentation.

**Only have installed packages?** Start with the
[installed-agent quickstart](getting-started/agent-start.md). It explains how to
match a preview to its docs, find public exports locally, adapt the checked
React starter, and prove one app view in the browser.

For a first dependency view, use the exact sources in the
[Vanilla](getting-started/vanilla.md) or [React](getting-started/react.md) starter.
Install [matching preview tarballs](getting-started/isolated-consumers.md#run-the-starter-in-a-new-project)
in a fresh project before copying the files. Several revisions can share one package version. Check the [docs revision](./releases.md#identify-the-preview-you-are-using)
against the tarball set.

Acceptance: render Gateway → Orders → Database, click the first edge, add
Payments, and verify the selection stays on Gateway → Orders. Give the host a
height and use only the documented package imports. The same install page
lists the strict TypeScript and production build commands.

| Need                                                         | Exact entry                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| App ownership, compatibility and opt-in limits               | [SDK boundaries and compatibility](concepts/sdk-boundaries.md)                            |
| Graph JSON structural contract                               | [RawGraph schema v1](/schemas/v1/raw-graph.schema.json)                                   |
| View JSON structural contract                                | [SavedView schema v1](/schemas/v1/saved-view.schema.json)                                 |
| Semantic, opaque-data, migration and callback boundaries     | [JSON contracts](concepts/machine-readable-docs.md)                                       |
| Executable public-export recipe (included directly in guide) | [JSON contracts recipe](concepts/machine-readable-docs.md#checked-public-consumer-recipe) |
| Core/engine public declarations                              | [API reference](api/reference/index.html)                                                 |
| First graph with rendering                                   | [Vanilla](getting-started/vanilla.md), [React](getting-started/react.md)                  |
| Package installation, Worker and SSR                         | [Isolated consumers](getting-started/isolated-consumers.md)                               |

Run `pnpm docs:contracts:check` for the classified schema/runtime matrix, `pnpm docs:consumer:check OUTPUT.json` for exact recipe typing and execution from installed public packages, and `pnpm docs:api` to build the API reference and check its links. A failing current recipe is a release gate: update its source and docs against the public API and rerun; do not bypass it with private source imports or loosened types. Agent discovery is documentation only; GraphSpotlight adds no chat/MCP engine subsystem.
