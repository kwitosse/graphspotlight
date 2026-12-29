# Share an orthogonal trunk

> For edges that start or end at the same node, use
> [`sharedLines`](../concepts/obstacle-routing.md#one-line-for-several-edges). This
> recipe is for a line that you place yourself between different nodes.

Let two edges share one straight segment while each original edge stays
selectable. Use this to reduce parallel lines without merging relationships.

<a href="../../storybook/?path=/story/orthogonal-trunk--inspect-original-edges" target="_self">Open the orthogonal trunk recipe</a>.
The fixture places two left-to-right relationships on the same horizontal
194-unit span above a measured obstacle. Payload and copy keep their own
right-side source ports and left-side target ports, with separate branches.
Retry runs independently between the same endpoints as payload. Receipt runs
in reverse. Both keep the stock router's bottom-side ports and original paths.

The host starts with a complete set of independent routes from
[`createObstacleRouter`](../concepts/obstacle-routing.md). It checks its two
authored candidate paths against the padded rectangles with the same clearance
as the router. The common span is a real segment in both replacement
polylines. The host accepts both routes together, using the existing layout
artifact contract with original IDs and geometry provenance. When the gate
blocks the span, the host uses the complete independent result for the new
scene. When independent routing cannot produce all four paths, the demo
reports an error and keeps the surface hidden.

A branch click can select one original edge. Within five CSS pixels of
multiple visible centerlines, the host lists the candidates and preserves
the current selection. The named edge buttons work with a keyboard. The
viewport PNG and SVG show the same paths and directed arrowheads as Canvas.
SVG keeps a separate path per edge, and the SDK's viewport SVG contains
drawing primitives rather than a graph file with edge IDs. Visual
[edge bundling](../concepts/edge-bundling.md) is a separate presentation option.

The counters measure stock router segment checks and additional rectangle
tests for this candidate. The crossing count measures strict perpendicular
intersections between the planned polylines, excluding shared spans and
touches at vertices. It is a fixture comparison, alongside the length of the
authored common span. The recipe runs the stock router every time.

On the open fixture, independent routes have two proper crossings, both
between retry and receipt. These two share the bottom ports of the same nodes,
and the router draws them on separate lines. The shared candidate has six
crossings and adds 48 rectangle checks to the router's roughly 300 checks. In the
blocked fixture, 12 candidate checks detect the gate. The independent router
needs slightly more checks than before and yields four routes with two proper crossings. A host adopting
this policy needs to decide whether the common span is worth the added
intersections.

A host with a known corridor and explicit member edges can copy this recipe.
Finding corridors automatically, choosing among competing trunks, reserving
space between trunks and scoring detours need a concrete application
requirement. This recipe supports the fixed positions and side midpoints
shown here. It uses the existing layout artifact API and Canvas renderer.
