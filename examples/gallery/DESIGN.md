# Atlas

The commerce map is the first demonstration. Render its seven fictional services
with the GraphSpotlight engine. The example owns the descriptions and the service
picker. Draw edges from caller to callee. Derive the highlighted neighborhood and
the inspector from the same selected ID.

## Type, color and spacing

Use the local system sans for controls and graph labels, Georgia for display and
documentation headings, and system monospace for short annotations. Load colors
from `examples/shared/product.css`. The light palette pairs warm paper with dark
green text. Reserve copper for Checkout and the keyboard focus role. Use a
separate blue hover stroke. Aim for 4.5:1 for text and 3:1 for large type and
control indicators against the adjacent surface. Selection has a thicker rim,
a highlighted path, a selected option and a written description.

Use 4, 8, 12, 16, 24 and 32 px increments. Give primary controls a 44 px target.
Keep line lengths under about 70 characters for prose. Place the inspector beside
the graph on desktop and below it on narrow screens. Preserve the graph's full
width on phones. Put long item lists behind the keyboard-operable disclosure.

## Drawing and movement

The reference map uses 1.5 px directed edges, 3 px highlighted paths, a 4 px
hover stroke and a 5 px selection stroke. Node size indicates the branching
service. The seven original symbols distinguish its supporting services.
Keep labels at a readable screen size during zoom and omit symbols once the node
radius falls below 8 screen pixels. Fit the rendered extent, including labels.
In dense examples, use the existing placement policy and suppress low-priority
edge labels at overview zoom. Waterpipe keeps its direction markers and its
19 px dashed selection contour. Its 11 px utilization channel sits inside a
14 px casing. Fill thickness expresses utilization throughout the routed length.

The map is stationary until input. Respect reduced motion for scrolling.
Use actual Canvas, native controls and the text companion for the same graph.
