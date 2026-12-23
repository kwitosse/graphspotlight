# Place a pipeline by its ports

Place a left-to-right or top-to-bottom pipeline so each edge connects to a
specific node port, using ELK. Use this when which port an edge uses matters.

<a href="../../storybook/?path=/story/hierarchical-port-placement--compare-fixed-ports" target="_self">Open the port-aware placement recipe</a>
to compare two ELK solves of the same flat graph. The node-endpoint comparison uses
the request built by GraphSpotlight's public ELK adapter. The opt-in solve adds
ports and binds edges to their IDs **before** invoking ELK Layered.

Switch between fixed and swapped outlets. Review and Archive trade places within the same rank
for both orientations. The parallel payload and retry edges preserve distinct
port IDs at both ends after each layout. With an allowed alternative, the host
rejects the occupied slot and picks the explicitly allowed outer side (north
in a horizontal pipeline, west in a vertical pipeline) before layout. If the
occupied slot is required, the host returns unsupported before sending any
layout request and retains the previous drawing. This fixture reserves one
edge per physical outlet. ELK itself supports sharing ports.

ELK 0.12.1 preserves side membership with `FIXED_SIDE` and can reorder ports
along that side. This fixture needs exact outlets, so it uses `FIXED_POS` with
node-relative coordinates and zero-size ports. The returned route section
must start and end at the named ports. The painting code uses these exact
root-space section coordinates, including bends, for the SVG comparison.
See [ELK port constraints](https://eclipse.dev/elk/reference/options/org-eclipse-elk-portConstraints.html),
[port sides](https://eclipse.dev/elk/reference/options/org-eclipse-elk-port-side.html)
and [coordinate systems](https://eclipse.dev/elk/documentation/tooldevelopers/graphdatastructure/coordinatesystem.html).

The candidate list and its exclusivity rule belong to this host. ELK does
not search a candidate set here. The stock `createElkLayout({ elk, ports: true })`
continues to reject constrained semantic ports. The
<a href="../../storybook/?path=/story/pipeline-port-fixture--route-review-pipeline" target="_self">routing fixture</a>
is the separate example for picking an obstacle-safe route after node placement.
This recipe covers a flat four-node graph with known rectangular boxes and one
section per edge. Compound placement, arbitrary port candidate optimization,
and transferring raw routes into GraphSpotlight's engine renderer remain open.
