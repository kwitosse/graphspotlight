# @graphspotlight/adapter-gexf

Optional static GEXF 1.3 import/export through `parseGexf` and `serializeGexf`.
Public Core validation plus exactly `@federicocarboni/saxe` 0.8.0; no engine,
DOM, layout or network ownership. Foundation packages do not depend on it.

One flat static graph supports original IDs, mixed directed/undirected edges,
self-loops and parallel relationships with explicit distinct kinds. The mixed
slot policy is an intentionally narrower subset: undirected edges reserve both
orientations, so overlapping directed edges need distinct kinds too. Missing
edge IDs receive explicitly reported, collision-checked adapter IDs.

Declared scalars: string, boolean, integer, long, float and double. Integer and
long use exact decimal strings; finite float/double retain signed zero. Defaults
are materialized within budgets. `edgeMetadata` keeps kinds/weights separate
from scalar business data; no implicit styling or analysis mapping.

Dynamic/slice/mutual, hierarchy, viz/style/position exchange, remaining scalar
types and foreign extensions reject with typed issues. No successful partial
result or implicit data stripping. Native ESM works in Node/SSR without globals.

See the [exchange guide](../../docs/guides/gexf-exchange.md),
[contract](https://github.com/kwitosse/graph-tool-research/blob/main/product/specs/gexf-adapter.md) and
[runnable example](https://graphora.194.164.194.141.sslip.io/vanilla/gexf/).

The parser is native ESM, Apache-2.0, with no runtime subdependencies. Exact pin
and artifact integrity match GraphML's reviewed lockfile entry. This pre-1.0 pin
does not promise future compatibility. `SAXE-LICENSE.txt` and
`THIRD_PARTY_NOTICES.md` ship with this package; the example distributes the same
license. Shared parser-admission tests run in the standard unit gate, including
raw less-than, CDATA-end, namespace, character/reference and chunk-boundary cases.
