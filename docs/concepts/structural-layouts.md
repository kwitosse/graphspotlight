# Measured radial, concentric and forest layouts

`createRadialLayout` arranges BFS distance rings around `rootId`;
`createConcentricLayout` groups equal metric values. Both implement `GraphLayout`
with optional measured node geometry and positions-only output. They create no
Workers and do not implement route or label placement. Existing layouts retain
their behavior.

```ts
const layout = createRadialLayout({ rootId: 'service', traversal: 'outgoing' })
const engine = createGraphEngine({ graph, renderer, layout })
engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 8 }))
await engine.runLayout({ fitToView: true })
```

Install current geometry for actual padded-body separation: absent optional
measurements are points and cannot describe a renderer's actual shapes. Geometry
must match graph/view identity. Labels do not affect spacing; producers may put
required persistent clearance in node padding. Required route/placement output
requests reject rather than implying routing/label support.

Radial traversal defaults to undirected. Outgoing/incoming respect directed
edges; undirected edges work both ways. Cycles/parallel edges are valid for BFS.
Unknown focus IDs reject. Each weak component gets its own root; the explicit
focus component is first. Other components choose a stable zero-parent root when
available, otherwise the first canonical key. Directed unreachable nodes occupy
an outer ring with `distance: null` and `unreachable: true`; its ring index is
not a finite graph distance. Isolates/components are packed separately.

Concentric layout defaults to the number of different weak neighbors, excluding
self-loops; parallel multiplicity does not inflate it. Optional
`metric(node, snapshot)` supplies any finite number, with exact equal values
sharing a ring. `order` is descending by default. Metric callbacks are pure,
application-owned, called once per node and not sandboxed or automatically sent
to Workers. Key ordering makes geometry stable across input permutation; output
patches retain input-node order. `startAngle` is normalized modulo a turn and
`direction` follows CircularLayout's mathematical angle convention. Change focus
by creating another layout, optionally through an application-owned wrapper.

Uniform angular slots use conservative padded-body circumscribed circles and
numeric clearance. Radii expand for chord and ring separation. This is spacious,
does not optimize crossings/labels, and is not a general all-pairs solver.
`getDiagnostics()` reports centers, radii, distances/metric values, point geometry,
roots and unreachable nodes.

`fixedNodeKeys`/`controlledNodeKeys` preserve active finite positions exactly;
missing persistent keys are ignored. A pinned weak component may only translate
as a whole. Translation comparison allows a tight, scaled floating-point
tolerance (four Number.EPSILON units); accepted pin coordinates themselves stay
exactly at their original values and are omitted from patches. Genuine
incompatible multiple pins reject. Conflicting fixed components or
exhausted bounded verification reject. Without pins the first/focus component
stays at `origin`; pins take precedence. Bounds include fixed nodes. Use
incremental layout for arbitrary local movement under other constraints.

Defaults cap 10,000 nodes, 50,000 edges and 100,000 fixed-component checks. Hard
ceilings are 20,000/100,000/1,000,000; geometry labels cap at 250,000 records.
Coordinates/radii stay finite within one billion world units; overflow rejects.
Validation, adjacency/BFS and ring passes are linear apart from bounded sorting
and existing component packing. Source data is unchanged; results are frozen.

## Tree and forest layouts

`createTreeLayout` positions a tree or disconnected forest using measured
subtree intervals and rank maxima. It shares the optional geometry, exact pins,
budgets and positions-only contract above. `direction` is TB, BT, LR or RL;
`levelGap` defaults to 64. Siblings use `nodeGap`, and weak components use
`componentGap`. All traversal, width and placement passes are iterative, including
deep chains. It does not produce orthogonal routes, avoid edge crossings or
move label centers.

```ts
const layout = createTreeLayout({
  mode: 'strict',
  traversal: 'outgoing',
  rootIds: ['owner'],
  direction: 'LR'
})
```

Strict outgoing/incoming traversal requires directed edges. Undirected/mixed
edges reject unless `traversal: 'undirected'` explicitly ignores their direction.
Strict directed inputs reject self-loops, parallel structural edges, multiple
parents and cycles. An explicit root with an existing parent in the chosen
direction also rejects; it is never silently reinterpreted. Zero-parent roots
for remaining components are added automatically. Incoming traversal reverses
the hierarchy, not source edges or their rendered arrow direction.

Strict undirected mode requires a forest: loops, parallel edges and cycles reject.
It allows at most one explicit root per weak component and supports rerooting at
any member. Without an explicit choice, the first canonical key is the root.
Root preferences are copied; child order uses canonical node/edge keys. Geometry
and results are deterministic for the same topology, metric values and options.

`mode: 'spanning'` accepts cycles and multiple parents, with stable BFS parents.
Explicit roots seed the forest; directed zero-parent roots follow, then remaining
unvisited nodes in canonical order. Multiple explicit roots may split one weak
component into several trees. All original edges remain present.
`getDiagnostics().treeEdgeKeys` lists the chosen parent edges;
`referenceEdgeKeys` lists every exact remaining visible edge key, including
loops, parallel leftovers and back/cross links. These are reference identities,
not specially routed or hidden edges. Original aggregate provenance remains
available through the engine view API.

The example's forest buttons explicitly load an acyclic fixture; the spanning
button loads the cyclic fixture and exposes its reference edge. Changing presets
is an application data action, separate from the layouts, which never drop edges.

[Try real measured bodies, rerooting and an exact pin](https://graphora.194.164.194.141.sslip.io/vanilla/structural-layouts/).
