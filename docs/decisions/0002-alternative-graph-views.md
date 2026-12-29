---
search: false
---

# 0002 Alternative graph views

> Decision record. For current behavior, check the linked guides and public API.

**Status** — Deferred for hyperedges and adjacency matrices. Sankey and chord views are
available, see [draw amounts as bands](../concepts/diagram-layouts.md#draw-amounts-as-bands).

## Hyperedges

An incident review could need to inspect an event that affected several services
and had several responders. The incident is one record, and membership says
which service or person participated in which role. Existing service
investigation examples use pairwise edges. The GraphML importer explicitly
excludes hyperedges, and the repository has no source fixture containing a
multiparticipant event with independently identifiable memberships.

The first representation to try is a virtual incident node with one spoke per
membership. Give each incident and membership its own stable source ID and each
projected incident node and spoke a deterministic ID in a separate view
namespace. A participant pick would select that participant. An incident node
pick would open the incident, and a spoke pick would open that membership and
its role. Use directed spokes only when the input supplies an oriented role.
A view filter that hides participants would leave the remaining memberships
visible and give the incident detail a visible and total participant count.

The incidence view retains roles, distinct memberships and event identity via
provenance. Ordinary paths would traverse two spokes through an extra node.
Ordinary degree, cuts and edge edit operations would consequently describe the
incidence graph. Atomic event removal, all-participants predicates and
participation multiplicity need the app's own relation contract. Projecting an
incident to pairwise edges would additionally lose its identity unless carried
as explicit provenance. The existing view projection contracts shortest paths
through supplied nodes; it has no virtual-node provenance contract.

Defer until a host can supply a real incident schema and specify what a filtered
incident, group selection and export mean. Keep the contract in an optional view
and retain membership and participant source IDs in its draw, pick and export
paths. The core edge contract stays binary.

## Adjacency matrix

The dependency investigation could use a matrix to inspect densely connected
services and distinguish reciprocal dependencies from several parallel links.
The current Dependency Flow journey exercises paths, filters and details. It
contains no dense comparison fixture or acceptance evidence for row ordering,
large scopes and cell inspection.

For a first recipe, use the same visible node IDs on both axes. Rows represent
origins and columns represent destinations. Parallel edges contribute separate
IDs to the same cell. Undirected edges contribute to both orientations except
on the diagonal, where a self-loop contributes once. A header selects the
source node. A nonempty cell shows the matching original relationships with
direction and individual selection. Empty cells carry no relationship selection.
Persist sort order separately from source identity and keep filtering and
selection in the app. An export must identify the row and column scope and
retain exact IDs in machine-readable output.

Defer until a dense fixture and an inspection workflow can compare this recipe
with the existing Canvas view. The recipe can consume a bounded public view
snapshot without a matrix package or renderer dependency in the core.

## Sankey

> Built since then as `createSankeyLayout` and `createFlowVisuals`. Amounts that form a
> cycle run back below the picture. The text below is the earlier reasoning.

A topology operator could compare measured traffic between stages over a fixed
observation interval. The repository's Waterpipe example uses utilization
percentages. Those values have different possible denominators, and adding them
would produce misleading ribbon widths. The investigations helper accepts edge
capacity for a calculation. That also does not supply an observed flow series,
stages or an interval.

A future recipe would take explicit stage IDs, a finite nonnegative quantity in
a common unit, a time interval and stable source relation IDs. A stage pick
would open its source entity or defined group. An aggregated ribbon pick would
open the original relations and their individual contributions. Repeated
entities would keep a distinct view key per stage and resolve to the same source
ID. Self-loops, backwards flows and imbalance require a visible policy approved
for the dataset before drawing. Exports would include stages, units, time
interval and constituent IDs.

Defer until a host supplies comparable measurements and chooses a policy for
cycles and incomplete data. Treat layout as an optional recipe on public APIs.

## Evidence needed to revisit

A candidate should publish a specific task and expected picks, replay a source
update while deriving the view, and verify that cancellation discards stale
output. Measure bounded work and repeated disposal. Compare visual picks,
accessible selection and exports with source provenance in a Chromium example
and an installed React consumer.

Repository references

- [Binary records](https://github.com/kwitosse/graphspotlight/blob/a63d30c/packages/core/src/types.ts) and [view provenance](https://github.com/kwitosse/graphspotlight/blob/a63d30c/packages/engine/src/view.ts)
- [Shortest-path projection](https://github.com/kwitosse/graphspotlight/blob/a63d30c/packages/engine/src/projection.ts) and [GraphML exchange](../guides/graphml-exchange.md)
- [Dependency Flow browser scenarios](https://github.com/kwitosse/graphspotlight/blob/a63d30c/tests/e2e/dependency-flow.spec.ts) and [Waterpipe utilization](https://github.com/kwitosse/graphspotlight/blob/a63d30c/examples/vanilla/waterpipe/src/waterpipe.ts)
