# JSON contracts and executable documentation

Use the versioned Draft-07 downloads for structural checks:

- [RawGraph schema v1](/schemas/v1/raw-graph.schema.json), identity `urn:graphora:schema:raw-graph:v1`.
- [SavedView schema v1](/schemas/v1/saved-view.schema.json), identity `urn:graphora:schema:saved-view:v1`.

These identities version the schema documents. RawGraph stays `{ nodes, edges? }`; SavedView keeps `version: 1`. Downloads are docs assets, not extra engine dependencies. Local references need no network resolution. The schemas describe parsed JSON values; reject nonstandard nonfinite numbers when configuring a validator.

Structural validation is the first step. Always call `parseRawGraphJson` or `parseSavedView` next. IDs normalize with `String(id)`: `1` and `"1"` collide even though JSON Schema sees different values. Runtime graph validation also checks endpoints and generated edge ID collisions. Saved-view parsing checks duplicate positions/selections/filter IDs, group membership/parents/cycles/collapsed references, configured synthetic membership and projection terminal/via overlap. Restore additionally checks source/projection identities, codec registration, decoded identities and available layouts. Missing source items in ordinary saved positions/selection are reported/pruned by restore, not universally rejected. A schema pass is never authorization to execute a callback or restore a view.

`data` in the JavaScript graph model can hold opaque objects. Persisted data must contain only JSON values: no functions, undefined, bigint, Date/class instances, accessors or cycles. `serializeRawGraph` rejects unsupported values in persisted fields instead of silently losing them; it reconstructs recognized graph fields and omits unknown graph keys. JSON cannot supply executable callbacks. The application chooses a registered codec and validates its configuration before reconstructing a predicate.

Saved-view compatibility is field specific. The parser reconstructs recognized top-level, camera, interaction, position, filter and group fields, ignoring their extra JSON keys. Group member IDs default to `[]` when absent/null; duplicate collapsed IDs deduplicate. Projection rejects unknown keys, normalizes/deduplicates/sorts IDs and fills default budgets (4 hops, 64 fanout, 50000 visits, 500 outputs, 10000 witness items). Aggregation rejects unknown descriptor keys and bounds each identity to 1024 JavaScript code units. Presentation requires exactly `codecId` and `config` with a restricted identifier. Its runtime copier enforces depth 8, 128 total entries, 4096 total string/key code units and 8192 encoded bytes. Schema per-container bounds are only part of this budget. JSON Schema string lengths count Unicode code points; runtime string budgets use JavaScript code units. Aggregate and Unicode budget mismatches require runtime validation.

Absent/null projection, aggregation and presentation mean disabled and disappear from canonical output. All other required v1 fields remain required. Unknown versions fail unless the application explicitly supplies `migrate`; the migration result passes the full current parser again. The schema accepts only current v1, not arbitrary legacy input. Registered codecs/layout availability and presentation transactions are restore context, outside static schemas.

## Checked public consumer recipe

This exact source is copied into an isolated installed-tarball consumer, strictly typechecked, then executed in Node. It needs no DOM or renderer. Add rendering/input using the [Vanilla guide](../getting-started/vanilla.md).

<<< ../recipes/json-view.ts

Run from `graph-library`:

```sh
pnpm docs:contracts:check
pnpm docs:consumer:check /tmp/graphora-doc-consumer.json
pnpm docs:api:check
```

`docs:build` runs both contract fixtures and the installed recipe before building the site; `site:build` and `release:check` inherit this gate. Commit a clean source revision before running it. The consumer command uses the existing build/pack/offline-install harness and fails with an actionable recipe/API message. It checks actual installed public exports, normalized-ID rejection, callback codec reconstruction, capture/serialize/parse/restore and cleanup. It does not prove browser rendering or a published registry version. This repository remains an unpublished development preview; no public installation availability is implied.

## Maintenance and drift

[Classified fixtures](https://github.com/kwitosse/graph-tool-research/blob/main/graph-library/tests/fixtures/documentation-contracts.ts) feed the standard Ajv Draft-07 validator and unchanged runtime parsers. Each fixture declares schema and runtime expectations separately. Canonical outputs must validate and parse again. New optional saved-view branches require both acceptance and rejection fixtures, not only a permissive schema property.

Ajv is an exact, development-only dependency (`6.15.0`), directly declared instead of resolved through ESLint. The lock already contained this version; only the root importer changes. The [upstream release](https://github.com/ajv-validator/ajv/releases/tag/v6.15.0) and [reviewed security advisory](https://github.com/advisories/GHSA-2g4f-4pwh-qvx6) were checked on 2026-11-18: the advisory's v6 patch starts at 6.14.0. This harness compiles checked-in schemas, disables `$data` and formats, and performs no remote loading. This is a bounded tooling decision, not a guarantee about arbitrary untrusted schemas or future advisories.

Update schemas, fixtures and recipe together when parser contracts change. Keep runtime semantic checks intact; do not weaken parsers to obtain artificial schema parity. Review [graph data](graph-data.md), [saved views](saved-views.md) and [API reference](../api/reference/index.html) alongside the fixture failures.
