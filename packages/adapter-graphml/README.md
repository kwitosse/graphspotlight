# @graphspotlight/adapter-graphml

Optional bounded exchange of one flat GraphML multigraph with original textual
IDs, mixed directions and explicitly typed scalar data. Depends only on Core
and pinned `@federicocarboni/saxe` 0.8.0; foundation packages gain no dependency.

```ts
import { parseGraphMl, serializeGraphMl } from '@graphspotlight/adapter-graphml'
const result = parseGraphMl(xml)
if (result.ok) {
  engine.loadGraph(result.document.graph)
  const output = serializeGraphMl(result.document)
  if (output.ok) saveText(output.xml)
}
```

Read the [supported subset and budgets](https://graphora.194.164.194.141.sslip.io/docs/guides/graphml-exchange.html).
Both functions return discriminated results with bounded issues and never
publish partial graphs/XML. The adapter owns no engine, DOM, network, auth,
schema fetching or layouts. Its built public ESM entrypoint works in Node22
without `window`/`document`, and the browser example uses the same API.

Schema key IDs index own-property scalar records; key types/domains/defaults
remain in the document. `long` values are exact signed-int64 decimal strings,
floats have binary32 semantics, and doubles preserve signed zero. Original
GraphML IDs remain strings, including leading zeroes. Numeric Core item IDs
export as canonical strings with a normalization count.

This first subset requires explicit edge IDs and rejects ports, compounds,
proprietary/structured XML and unknown keys. It does not infer visual bindings;
unmapped labels, positions and styles fail export. Roundtrip means equivalent
topology/schema/effective scalars, not original formatting or default spelling.
GEXF remains separate. The parser exposes no source-position API, so diagnostics
provide known item/key context without inventing line/column metadata.

See the packaged `THIRD_PARTY_NOTICES.md` and `SAXE-LICENSE.txt` for the
Apache-2.0 dependency license; Graphora's publishing decisions remain separate.
[Runnable example](https://graphora.194.164.194.141.sslip.io/vanilla/graphml/).

Before changing the parser version, rerun the independent XML admission corpus:
`pnpm --filter @graphspotlight/adapter-graphml test:parser`, then the GraphML unit and
browser tests. Upstream conformance claims alone are not acceptance evidence.
