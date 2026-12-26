# @graphspotlight/adapter-graphology

Optional structural adapter for translating Graphology-like graph instances
into GraphSpotlight `RawGraph` input, explicit snapshot pulls and consumer-owned export.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

## Purpose

- keep Graphology support outside `@graphspotlight/core`
- preserve GraphSpotlight's project-owned normalized graph store
- let users bridge existing Graphology data into the engine-first API

## Dependency Posture

This package does not depend on `graphology`. It accepts the small structural
surface GraphSpotlight needs: `forEachNode` and `forEachEdge`. Applications can pass
a real Graphology graph instance without making Graphology a transitive
dependency of GraphSpotlight's foundation packages.

## Mapping

Default mapping:

- Graphology node keys become GraphSpotlight node IDs.
- Graphology edge keys become explicit GraphSpotlight edge IDs.
- `attributes.label` becomes a GraphSpotlight label when it is a string.
- numeric `attributes.x` and `attributes.y` become a GraphSpotlight node position.
- serializable attributes other than `label`, `x`, and `y` become GraphSpotlight
  attributes.
- original Graphology attribute objects are preserved as `data`.
- undirected Graphology edges map to `directed: false`.

Use mapping options when an application needs different labels, positions,
data, or attributes.

This legacy helper keeps live `data` references and does not detect mutation.
Its nullish getter fallbacks remain unchanged, including a `getNodePosition`
return value of null falling back to finite source x/y.

## Isolated capture and explicit pull

```ts
import {
  captureGraphologySnapshot,
  createGraphologyPullBridge
} from '@graphspotlight/adapter-graphology'

const capture = captureGraphologySnapshot(graphology)
const bridge = createGraphologyPullBridge({
  source: graphology,
  store: engine.store,
  reconciliation: { mode: 'replace', positions: 'preserve' }
})
const result = bridge.pull()
bridge.dispose()
```

The new APIs require observable Graphology iteration, count/option fields, `on`
and `removeListener`. They capture immutable, detached plain JSON before applying
mapping callbacks. Functions, prototypes, getters, cycles, sparse arrays and
nonfinite values reject; use the legacy helper with an application-owned policy
when opaque data is necessary. Supported public Graphology mutations during
mapping reject before adoption. A second content capture also detects final
nested changes. Direct writes through retained nested references bypass event
observation: sources must remain quiescent and callbacks pure during a pull.

Pull adopts additions, removals, rewiring and attribute/data changes through one
Core reconciliation batch. Unchanged JSON values are a true no-op even if object
key order changes. Existing positions are preserved by default; `replace` adopts
or clears source coordinates. Explicit `upsert` never infers deletion. IDs use
Core/Graphology string normalization; existing matched Core ID representations
remain, and keyed multiedges, direction and empty keys are retained.

`targetCommitted` distinguishes rejection from a published-then-stale/error
outcome. An observer may throw, change the source or dispose after a batch commits;
that batch is never described as rolled back. Reentrant pulls report `busy`;
there is no automatic retry, queue, event replay or reverse write. Temporary
listeners are removed after each pull. A removal failure makes the controller
terminal so repeated calls cannot accumulate scopes. Dispose releases live
source/store/mapping ownership; later calls expose the last diagnostic version.

Defaults/hard ceilings for `limits`: nodes 10000/100000, edges 50000/500000,
JSON depth 32/128, visited entries 4000000/40000000, total string units
32000000/320000000, diagnostic sample IDs 100/1000. Node/edge limits also cover the
existing target before diff work. A capture reads every value about five times,
so the default entry and string budgets fit 10,000 nodes and 50,000 edges with
about six short attributes each. App iterator/callback execution time is not
bounded by these counters. Graph-level attributes have no Core counterpart and
are counted as excluded.

## Graphology consumer handoff

```ts
import Graph from 'graphology'
import { graphSnapshotToGraphology } from '@graphspotlight/adapter-graphology'

const exported = graphSnapshotToGraphology(engine.snapshot())
const candidate = new Graph(exported.graph.options) // application dependency
candidate.import(exported.graph)
candidate.setNodeAttribute('gateway', 'checked', true)
// Publish this application-owned reference only after import succeeds.
```

The serialized graph preserves canonical keys, endpoints, direction, multiedges
and loops with compatible mixed/multi/self-loop constructor options. The carrier
and report are frozen. Its detached payload is mutable and transferred to the
consumer: Graphology adopts attribute objects and must be able to edit them.
Export afresh or explicitly clone before handing the same payload to another
consumer. Consumer edits affect neither Core nor the original Graphology source.

Default projection maps labels/positions to label/x/y attributes. Conflicting
Core attribute keys label/x/y reject instead of being overwritten. Custom
`mapNodeAttributes`/`mapEdgeAttributes` return the complete validated JSON object.
Opaque Core data is omitted by default and counted in `nodeDataOmitted` and
`edgeDataOmitted`, with bounded sample IDs. No lossless opaque-data roundtrip is
claimed. The adapter never clears/imports into a foreign live instance: a failing
external import can be partial, and the app discards its candidate.

See the data roundtrip example (`examples/vanilla/data-roundtrip/`)
for a real editable Graphology source, explicit adoption and a fresh consumer.
The workspace verifies graphology 0.26.0 and graphology-types 0.24.8 as development
dependencies only; this package's runtime dependency remains Core alone.

For a complete move from a Graphology app, including what carries over and
which display and layout properties the application maps itself, see the
Graphology migration guide in `docs/migrations/graphology.md`.

## Non-Goals

- Graphology is not a core dependency.
- GraphSpotlight does not mutate the source Graphology graph.
- No live/bidirectional synchronization or external-writer transaction is offered.
- Graphology algorithms and metrics remain outside this package.
- Import/export formats such as GEXF or GraphML remain separate adapter work.
