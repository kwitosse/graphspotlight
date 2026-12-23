---
title: Save Graph Filters as JSON
description: Filter nodes by attributes and distance from a node, save the query as JSON and apply it again later.
---

# Saved graph queries

Filter nodes by attributes and neighborhood distance, and save the query as JSON.
Use it for local visual investigation; it is not a database query language.

`queryGraph` combines typed node attribute tests with optional hop limits.
It uses `traverseNeighborhood` for BFS and `getTraversalPath` for exact original
parent-edge evidence. Filtering is not authorization; supply only an authorized source.

```ts
import {
  queryGraph,
  projectGraphQuery,
  stringifyGraphQuery,
  parseGraphQuery
} from '@graphspotlight/analytics'
const recipe = parseGraphQuery(
  JSON.stringify({
    version: 1,
    scope: 'visible',
    where: {
      kind: 'and',
      conditions: [
        { kind: 'attribute', field: 'team', op: 'eq', value: 'Platform' },
        {
          kind: 'or',
          conditions: [
            { kind: 'attribute', field: 'risk', op: 'gte', value: 2 },
            { kind: 'attribute', field: 'risk', op: 'missing' }
          ]
        }
      ]
    },
    hops: { direction: 'out', minDepth: 1, maxDepth: 2 }
  })
)
const result = queryGraph(engine.snapshot(), engine.viewSnapshot(), recipe)
// Recheck immediately before publishing highlights, and on source/view changes.
const view = engine.getViewState()
const projection = projectGraphQuery(
  result,
  engine.snapshot(),
  view.status === 'current' ? view.snapshot : null
)
engine.setInteractionState({
  ...engine.getInteractionState(),
  ...{
    highlightedNodeIds: projection.highlightedNodeIds,
    highlightedEdgeIds: projection.highlightedEdgeIds
  }
})
const localJson = stringifyGraphQuery(recipe)
```

Each `matches` entry names its root and matched target separately from its
path's node/edge IDs. Output `nodeIds` includes evidence path nodes; these are
not all predicate matches. Paths use minimum BFS distance and one original
parent edge, so parallel edges are never expanded to induced neighbors.
An undirected edge can be crossed in either direction. Hop limits are inclusive;
a zero-hop query includes roots when `minDepth` is zero. Use `hops: null` to
return only predicate matches.

Attributes are single own keys in `node.attributes`; no nested paths, data
coercion or getters. Missing means absent/undefined; null is present. Equality
uses exact scalar type, `gte` requires finite numbers, and `contains` performs
case-sensitive string matching. Wrong types fail their comparison. AND/OR are
nonempty, at most 16 children, 64 total conditions and 8 levels deep. Attribute
names are at most 128 characters; scalar strings at most 256. JSON input is
limited to 196,608 characters. Versions, operators and extra properties are
validated before computation. Restore never serializes or runs functions.

Visible scope intersects source identities with visible membership and queries
canonical source attributes. It excludes synthetic groups and summary edges.
Source scope can return hidden originals; projection only highlights currently
visible originals. A view error supplies `null` to projection and clears
highlights. Source version or canonical node/edge array replacement invalidates a result,
including equal versions from independent stores. Ordinary source snapshot
wrapper reads stay fresh. Visible snapshot replacement invalidates a result. Abort signals invalidate publication too.
Applications must refresh the projection when those states change and clear
highlights on reset, supersede and disposal.

Limits can be lowered using `maxInputNodes`, `maxInputEdges`, `maxWork`, and
`maxResults`, with hard ceilings 10,000 / 25,000 / 100,000 / 1,000. Work includes
conservative scan/index charges for every root, BFS adjacency visits, predicate
tests and path extraction. Results and match evidence both count against the
result limit. A limited result is **incomplete** and exposes no partial IDs or
paths. A completed empty result says no matches; a hop boundary alone does not
make the result incomplete. Cancellation is cooperative between charged units;
a running synchronous callback cannot process a new browser click. The shared
builder yields before starting, so queued work can be cancelled.

The runnable Vanilla and React examples under `examples/*/saved-queries` share
one controller and demonstrate native keyboard controls, errors, empty results,
source/view changes and cancellation. Save query writes validated local JSON.
Copy it to retain it after closing the page. Save view and query exports a versioned app-owned envelope containing the full
validated query and existing SavedView. A fixed small `SavedViewPresentationCodec`
marker binds that restore to the app controller, without putting the large AST
inside the presentation codec budgets. Envelope, query, view and marker are
validated before canonical restoration begins. Restore never executes the query. That example codec is app-owned; it does not create another
history, graph store, UI package or persistence backend. The demo supplies its Commerce filter codec; other app-specific filters still
require their existing SavedView filter codecs. A later SavedView restore failure
keeps its existing phase/error policy: the recipe is published only in the final
presentation apply phase, old computation is invalidated at begin, and no query
is automatically rerun.
