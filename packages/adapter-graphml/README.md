# @graphspotlight/adapter-graphml

Optional bounded exchange of one flat GraphML multigraph with original textual
IDs, mixed directions and explicitly typed scalar data. Depends only on Core
and pinned `@federicocarboni/saxe` 0.8.0; foundation packages gain no dependency.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { parseGraphMl, serializeGraphMl } from '@graphspotlight/adapter-graphml'
const result = parseGraphMl(xml)
if (result.ok) {
  engine.loadGraph(result.document.graph)
  const output = serializeGraphMl(result.document)
  if (output.ok) saveText(output.xml)
}
```

Read the [supported subset and budgets](../../docs/guides/graphml-exchange.md).
Both functions return discriminated results with bounded issues and never
publish partial graphs/XML. The adapter owns no engine, DOM, network, auth,
schema fetching or layouts. Its built public ESM entrypoint works in Node22
without `window`/`document`, and the browser example uses the same API.

Schema key IDs index own-property scalar records; key types/domains/defaults
remain in the document. `long` values are exact signed-int64 decimal strings,
floats have binary32 semantics, and doubles preserve signed zero. Original
GraphML IDs remain strings, including leading zeroes. Numeric Core item IDs
export as canonical strings with a normalization count.

Files from NetworkX, igraph and yEd import as they are. Edges without an ID, or
with a repeated one, get a stable generated ID listed in
`report.generatedEdgeIds`. IDs may contain spaces. yEd labels, geometry, colors
and basic shapes become labels, positions and style attributes. Everything
skipped is named in `issues` with `severity: 'info'`.

Nested graphs, port declarations and port edge references fail atomically with
`GRAPHML_UNSUPPORTED` and the owning group, node or edge ID when available, as do
references to undeclared keys. Labels, positions and styles are not scalar data
and fail export until you map them to declared keys. Roundtrip means equivalent
topology/schema/effective scalars, not original formatting or default spelling.
GEXF remains separate. The parser exposes no source-position API, so diagnostics
provide known item/key context without inventing line/column metadata.

See the packaged `THIRD_PARTY_NOTICES.md` and `SAXE-LICENSE.txt` for the
Apache-2.0 dependency license; GraphSpotlight's publishing decisions remain separate.
Runnable example (`examples/vanilla/graphml/`).

Before changing the parser version, rerun the independent XML admission corpus:
`pnpm --filter @graphspotlight/adapter-graphml test:parser`, then the GraphML unit and
browser tests. Upstream conformance claims alone are not acceptance evidence.
