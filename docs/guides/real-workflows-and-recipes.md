# Real workflows and reusable application recipes

[Open the real Documentation references example](../../vanilla/documentation-references/index.html).

WEB-11 / ADOPT-07 share one evidence trail. Reuse these application compositions
over the public engine instead of introducing an app SDK or UI package.

| Workflow                  | Actual source and meaning                                                                                                         | Existing consumer and boundaries                                                                                                                                                                                                                                                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workspace dependencies    | 23 actual package manifests, 55 declared internal dependency edges, content-hashed snapshot, MIT; private repository              | [Dependency explorer](./dependency-explorer.md#real-workspace-showcase). Source/declared dependency/version/license facts; no production, usage or public npm claim. Accepted #177 recording remains scoped to its named revision.                                                                                                                                             |
| Documentation references  | 14 actual first-party documents, 8 literal link occurrences in the checked-in snapshot, full MIT notice and source/license hashes | Focused Vanilla consumer in `examples/vanilla/documentation-references/`. Which curated documents directly link to Saved views? Literal directed references; no prerequisite inference, exhaustive knowledge graph or usage analytics. Extraction, types, build and both Chromium visitor cases passed. See the integrated [workflow checks](#documentation-reference-checks). |
| Geographic infrastructure | Seven fictional services, fictional schematic relationships and synthetic local grid                                              | [Geo guide](./geographic-infrastructure.md). Real public Vanilla/React adapter consumers and copied-recipe evidence establish domain/engine separation; synthetic infrastructure is not a second real dataset or customer deployment.                                                                                                                                          |
| Commerce dependencies     | Explicitly fictional service dependency fixture                                                                                   | [Original explorer](./dependency-explorer.md). Useful interaction recipe and domain composition; not real source or customer evidence.                                                                                                                                                                                                                                         |

## Four recipes already present

| Recipe          | Public building blocks                                                                            | Application-owned decision and source                                                                                                                                                                                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Legend          | `createCategoricalStyleScale`, `createRadiusStyleScale`, `.map`, `.legend` from renderer          | [Scale recipe](../concepts/style-scales.md). Accessible HTML belongs to the application. The documentation consumer derives categories from real directory names and renders the same categorical scale model as the nodes. Highlight/selection overrides are separate.                                           |
| Search          | `searchGraph`, `createGraphExploration`, native `attachGraphResultList` / React `GraphResultList` | [Exploration contract](../concepts/reusable-exploration.md). Domain text mapping belongs to the app. Search reads a public source snapshot; it does not move the camera or secretly change graph filters. Hidden originals retain explanations.                                                                   |
| Details         | Public source IDs, engine snapshot/store getters, public selection and logical focus              | [Dependency mapping](./dependency-explorer.md#real-workspace-provenance) and [Geo binding](./geographic-infrastructure.md#bring-your-own-data). The documentation consumer displays literal label/destination, physical line, source and target path, fragment and source URL; selection/focus stay engine state. |
| Graph and table | `createGraphExploration`, `searchGraph`, public view filters and interaction state                | [Coupling recipe](../concepts/graph-investigations.md#couple-the-graph-and-table), existing `examples/shared/graph-table.ts`. The new consumer mounts that same presenter, rather than another table/store. Filtering and focus are explicit; source IDs, positions and camera retain their established meanings. |

The new app-owned files live under `examples/vanilla/documentation-references/`:
`scripts/dataset.mjs` extracts the bounded authored references, `src/dataset.json`
retains provenance/MIT, `src/data.ts` maps facts to RawGraph and presentation
positions, and `src/main.ts` composes public APIs with the shared table.
No new private SDK entrypoint or renderer-owned domain logic is introduced.

The bounded parser admits simple inline Markdown links on prose lines and
resolves relative .md/.html paths only within the curated documents. Codefences,
inline/indented code, images, HTML lines, reference syntax, title/nested/escaped
forms, external/root-relative/query-bearing/encoded and uncurated links are
excluded. Same-document fragments are preserved; anchor existence is unchecked.
The displayed answer means “these recognized occurrences in this curated
snapshot”, not “all references in GraphSpotlight”. Real repository links still require
access to the private source. Each document/license hash and original link line
is checked against local source bytes by the focused Node tests.

## Documentation reference checks

The dataset unit checks validate source hashes, license notices and extracted
link locations. Run `pnpm examples:build:documentation-references` to regenerate
the built example after those checks. After `pnpm site:build`, run the focused
Chromium cases:

```sh
pnpm test:e2e:built tests/e2e/documentation-references.spec.ts
```

The examples retain their own UI and presets. See the
[SDK boundaries](../concepts/sdk-boundaries.md) for application ownership.

For domain-specific diagram choices, see [diagram profiles](diagram-profiles.md).
