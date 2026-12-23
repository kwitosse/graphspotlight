# Compare utilization and absolute flow

Compare two ways to show flow: fill level for utilization and line width for
absolute volume. Use this to choose between them.

<a href="/storybook/?path=/story/flow-band-comparison--compare-flow-widths" target="_self">Compare Waterpipe and flow bands</a>. Supply and Reuse both use 50% of their own capacities. Supply carries 5 L/min and Reuse carries 3 L/min. The Waterpipe fills have equal width. The bands have widths of 45 and 27 world units. At Mixer, 8 L/min enter and 8 L/min leave.

| Published path                                                                           | What it establishes                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Waterpipe and the capacity story](../concepts/custom-canvas-visuals.md#waterpipe-edges) | Pipe fill communicates utilization along or across a connection. The host supplies the percentage and can choose pipe widths. The capacity story compares maximum flow, capacity, and cuts.      |
| [Inspectable corridors](../concepts/edge-bundling.md)                                    | Bundling shares route segments while retaining source IDs. A shared stem's geometry carries no volume or conservation rule. Corridor picking provides its set of represented edges.              |
| [Atomic layout composition](../concepts/layout-pipeline.md)                              | Position, route and label stages validate and publish geometric changes. A route supplies a centerline. Flow conservation, stacked attachments and proportional bands belong to the application. |
| [Custom Canvas visuals](../concepts/custom-canvas-visuals.md)                            | A visual can supply its own bounds, drawing, hit region and SVG primitives. PNG draws the same geometry. These hooks also support a shared source-ID selection with a native value table.        |

## How the recipe works

The fixture is a directed, three-stage network with ordered node slots. Each link retains its original ID. Within a node, bands pack in peer-slot order with link ID as the tie-break. A constant nine world units per L/min sets both band cross-sections. All adjacent stages use the same horizontal span. At any horizontal position, the vertical separation of a band's boundaries is constant, so the filled area is proportional to the same flow. Mixer balances totals without assigning particular incoming litres to particular outlets. The empty Bypass remains in the table and has no band or band hit region.

Node IDs, link IDs and endpoint references must be non-empty strings. The recipe preserves their exact characters, including whitespace. The helper accepts at most 12 nodes and 24 adjacent-stage links, four nodes and 16 L/min per stage, integer flows from 0 to 16, and capacities from 1 to 32 L/min. It rejects absent endpoints, repeated IDs or node slots, backward or skipped stages, negative, missing or non-finite values, flow above capacity, and unbalanced intermediate nodes before returning geometry. A zero-height node uses a small marker. Source link values enter both charts and the native table. Selecting a positive flow highlights its source ID in both views and their viewport exports without changing geometry. Selecting zero highlights the empty Waterpipe track. The flow-band canvas and its exports have no band for zero. Numeric values and zero-flow selection remain available through the table.

To reuse, copy the Storybook `flow-band-comparison.tsx` and render `<FlowBandComparison />` in a React TypeScript project with the public Core, Engine and Renderer packages. This recipe is an opt-in alternative host view. Larger networks, crossing minimization, circular flows, additional column rules, animated updates and export of the HTML value table are separate requirements.

## Why there is no chord diagram

Defer a Chord or Arc pilot until there is a task that needs pairwise exchange, such as comparing reciprocal flows between departments. Those views arrange relationships by endpoints around a circle or line. The current fixture asks readers to trace ordered stages and verify the mixer balance. It establishes a reason to try bands and supplies no evidence that a circular layout improves that task. [Sankey flow width](https://github.com/d3/d3-sankey#sankeylinks), [Chord flow matrix](https://d3js.org/d3-chord/chord).
