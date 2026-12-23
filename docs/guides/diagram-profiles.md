# Choose building blocks for a domain diagram

Find a matching example and the public building blocks for a domain diagram.
Use this before you decide what your app has to add itself.

Start with what someone needs to read or decide. The [SDK boundary](../concepts/sdk-boundaries.md) puts topology, layout, drawing and input in GraphSpotlight. Your app owns the source records, notation, validation and workflow rules. The examples below use synthetic data.

| Profile        | Example and public building blocks                                                                                                                                                                                                                                                                                                                             | Host rules and decision                                                                                                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Flowchart      | Reuse the [proofing schedule](dependency-schedule.md) to inspect directed steps and dependencies. Use labeled rectangles and arrows from [node and edge styles](styling.md) with `createConstrainedDagLayout` for an acyclic flow, or authored positions for a fixed schematic.                                                                                | Go for reading a sequence of steps. Define starts, terminals, branches and legal loops in your model. The schedule validates its own finish-to-start links. If a workflow permits loops, choose placement outside the strict DAG contract.                               |
| Decision tree  | Try the [proof checklist decision](#follow-a-proof-checklist-outcome). Four nodes and three directed links use a diamond, two labeled branches and fixed positions. For a larger rooted tree, start with `createTreeLayout` and the [tree and record examples](../concepts/structural-layouts.md#tree-and-forest-layouts).                                     | Go for one boolean input and two outcomes. The host chooses the active source edge. Expression evaluation, precedence among several conditions, unknown input and decision editing would need a host policy.                                                             |
| BPMN and lanes | Reuse [team lanes](team-lanes.md) for owner bands and dependency ranks. `createConstrainedDagLayout` checks the DAG and assigns ranks. Host `arrange()` sets positions from ranks, measured node sizes and team membership. The host's Canvas layer paints the bands. [Orthogonal routing](../concepts/obstacle-routing.md) is a separate placement follow-up. | Go for owner lanes. Defer BPMN processes and exchange until a pilot supplies a model for pools, events, gateways and permitted flow types. A painted category band has no process semantics. [OMG BPMN](https://www.omg.org/spec/BPMN/2.0.2/About-BPMN)                  |
| UML classes    | [Measured HTML cards](../concepts/measured-html-nodes.md) can display names and compartments. [Edge markers](../concepts/styling.md#dashed-relationships-and-endpoint-markers) and directed links supply drawing primitives. Choose hierarchical placement for an acyclic inheritance projection, or start with fixed positions when combining relation types. | Defer until there is a concrete view and a source schema for members, generalization, association ends and multiplicity. In particular, settle which semantics and card content need to survive export. [OMG UML](https://www.omg.org/spec/UML/2.5.1)                    |
| Mindmap        | Reuse the [team tree](../concepts/team-reroot.md) to explore branches from a local viewing root, or use the [radial layout](../concepts/structural-layouts.md) for a hub-centered view. A stable root and branch labels stay with the host.                                                                                                                    | Go for browsing a small connected topic tree. Define whether cross-links are displayed alongside the tree and whether a new viewing root persists. The team recipe changes positions and preserves original reporting direction. Defer authoring until a pilot needs it. |
| Logic gates    | The [port-aware pipeline](hierarchical-port-placement.md) shows named attachments and directed wires. [Reusable node templates](../concepts/group-node-template.md) illustrate the Canvas drawing, hit-test and SVG hooks needed for a custom symbol. Fixed or port-aware placement serves a small schematic.                                                  | Defer until there is a consumer for a circuit model. Define gate arity, wire-to-port compatibility, signal values, fan-out and feedback behavior before building a gate palette or simulator.                                                                            |

## Follow a proof checklist outcome

<a href="../../storybook/?path=/story/proof-decision--follow-checklist-outcome" target="_self">Open the proof checklist decision</a>.
Start with the checklist incomplete. The native status gives **No · Revise draft**.
Focus **Checklist complete** and press Space. The thicker branch now leads to
**Yes · Send to proof**. Press Space again to return. The source IDs, directions,
branch labels and world positions are the same in both states.

Use **Download SVG** to capture the current branch emphasis. The vector contains
the diamond, both labels and the original directed arrows. The graph crop can
shift to fit the current appearance. The checkbox and the
native readout belong to the live host. Copy `proof-decision.tsx` from the story
and render `<ProofDecision />` in a React application with compatible
`@graphspotlight/core`, `@graphspotlight/engine` and
`@graphspotlight/renderer` packages. This is a one-step preview for a synthetic
checklist. It sends no document and starts no process.

## Choose the export that matches the job

[Canvas SVG](../concepts/svg-export.md) and [PNG](../concepts/bitmap-export.md)
capture the visible graph. SVG draws native symbols, labels and routes as vectors.
For custom shapes that must survive, supply an SVG hook or choose the explicit
raster policy. For lane bands painted by a Canvas-only layer, PNG can paint the
layer and SVG reports it omitted. Layers can extend beyond graph crop bounds.
Native HTML controls and measured card DOM stay in the host. The
[image export example](../../vanilla/image-export/index.html) demonstrates
the scopes and fallbacks.

For editable source exchange, persist the app's model with its stable IDs and
explicit relation types. The [GraphML adapter](graphml-exchange.md) exchanges one
flat graph and declared scalar fields. It rejects nested graphs and ports.
A drawing export or a flat adapter has no mapping for domain validation,
process execution, a UML metamodel or gate simulation.
