# Compare workloads on graph nodes

Show the workload mix of each service as a ring or bar chart on its node. Use
this to compare shares across services at a glance.

<a href="../../storybook/?path=/story/node-microcharts--compare-workloads" target="_self">Open the workload chart recipe</a>
to switch between a segmented ring and a bar profile. Both views use the same
synthetic service counts and the same within-service 0–100% scale. Compare
shares between services and use the table for absolute counts.

The ring starts at the top and runs clockwise. Bars follow the same category
order from left to right. The first three named workloads have
their own marks. All later workloads share an Other mark, with the original
counts and shares available in the table. A zero total shows 0. A `null`,
`undefined` or empty array slot is shown as Missing in the table and as a
question mark on the card, including for counts grouped under Other. In either
case the chart suppresses shares. Pick a card on the graph or use the native
service selector to read the table.

The host uses the public measured-node and custom-visual APIs. A card retains
its selection and edge attachments at either zoom level. Its marks have
node-local coordinates, so they scale with the graph. Individual marks carry
information and have no separate hit targets. The narrow view keeps the native
selector and values available even when a mark becomes too small to read.

The detached graph PNG includes the card drawings. SVG uses safe vector paths
and rectangles for the same marks. Both files carry the graph and its labels.
Send the exact-value table with an export that needs the full counts. The
example ships without a font or image asset and uses no chart library.

**Compare drawing cost** prepares and draws both charts for the same four
services on a detached 280×58 Canvas at 1×. It reports mark counts and median
preparation and Canvas command time per batch, after three warm-up samples.
The rendered graph uses one shared Canvas and cached chart geometry. The
comparison excludes SDK frame scheduling, compositing, export, presentation
latency and device benchmarking.
