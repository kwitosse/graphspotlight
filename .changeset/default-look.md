---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
---

Graphs without own styles look calmer and sharper, in light and dark. Nodes get
an outline in the background color, edge labels are smaller than node labels,
wide lines no longer blunt their arrow tips, and active items get a soft glow.

The built-in colors for hover, focus, selection and highlighting now follow the
theme's background, so they stay readable on dark ones. `engine.setTheme` picks
the matching set. Their line widths are minimums, so an edge that is wide
because of its data no longer shrinks when it is highlighted or selected.
`renderColorScheme(theme)` tells which one applies.

New options: `haloWidth` on nodes and edges, `edgeLabel` in the theme, and
`interactionFadeMs` on the Canvas renderers. Changes between interaction states
fade for 140 ms, except in graphs with more than 2,000 items and for people who
prefer reduced motion.

**Changed defaults:** node fill, outline, edge, label and interaction colors,
and an arrow size of 8 instead of 9. Pass a `theme` or `interactionStyles` to
keep your own values.
