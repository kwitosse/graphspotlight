# Agent discovery index

Graphora preview packages use `0.0.0` across multiple revisions. Match supplied
tarballs to [the docs revision](./releases.md#identify-the-preview-you-are-using)
and start with [standalone installation](./getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app).
The guides, schemas and API reference below describe this docs build.

| Need                                                         | Exact entry                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Graph JSON structural contract                               | [RawGraph schema v1](/schemas/v1/raw-graph.schema.json)                                   |
| View JSON structural contract                                | [SavedView schema v1](/schemas/v1/saved-view.schema.json)                                 |
| Semantic, opaque-data, migration and callback boundaries     | [JSON contracts](concepts/machine-readable-docs.md)                                       |
| Executable public-export recipe (included directly in guide) | [JSON contracts recipe](concepts/machine-readable-docs.md#checked-public-consumer-recipe) |
| Core/engine public declarations                              | [API reference](api/reference/index.html)                                                 |
| First graph with rendering                                   | [Vanilla](getting-started/vanilla.md), [React](getting-started/react.md)                  |
| Package installation, Worker and SSR                         | [Isolated consumers](getting-started/isolated-consumers.md)                               |

Run `pnpm docs:contracts:check` for the classified schema/runtime matrix, `pnpm docs:consumer:check OUTPUT.json` for exact recipe typing and execution from installed public packages, and `pnpm docs:api:check` for declaration/reference drift. A failing current recipe is a release gate: update its source and docs against the public API and rerun; do not bypass it with private source imports or loosened types. Agent discovery is documentation only; Graphora adds no chat/MCP engine subsystem.
