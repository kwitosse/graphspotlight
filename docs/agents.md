# Agent discovery index

Current status: unpublished Graphora preview, development packages `0.0.0`. Read the [library guide](https://github.com/kwitosse/graph-tool-research/blob/main/graph-library/AGENTS.md) and source revision before editing. Installed local tarballs provide reproducibility; they are not registry publication evidence.

| Need                                                         | Exact entry                                                                               |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Graph JSON structural contract                               | [RawGraph schema v1](/schemas/v1/raw-graph.schema.json)                                   |
| View JSON structural contract                                | [SavedView schema v1](/schemas/v1/saved-view.schema.json)                                 |
| Semantic, opaque-data, migration and callback boundaries     | [JSON contracts](concepts/machine-readable-docs.md)                                       |
| Executable public-export recipe (included directly in guide) | [JSON contracts recipe](concepts/machine-readable-docs.md#checked-public-consumer-recipe) |
| Core/engine public declarations                              | [API reference](api/index.md)                                                             |
| First graph with rendering                                   | [Vanilla](getting-started/vanilla.md), [React](getting-started/react.md)                  |
| Installed consumer constraints                               | [Isolated consumers](getting-started/isolated-consumers.md)                               |

Run `pnpm docs:contracts:check` for the classified schema/runtime matrix, `pnpm docs:consumer:check OUTPUT.json` for exact recipe typing and execution from installed public packages, and `pnpm docs:api:check` for declaration/reference drift. A failing current recipe is a release gate: update its source and docs against the public API and rerun; do not bypass it with private source imports or loosened types. Agent discovery is documentation only; Graphora adds no chat/MCP engine subsystem.
