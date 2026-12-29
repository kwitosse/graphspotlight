---
title: Ready-Made Node and Edge Styles
description: Turn nodes into metric cards, rings, pies or portraits and edges into gradients, moving dashes or roads with one function call.
---

# Ready-made node and edge styles

Call one function to turn every node into a card, a ring, a pie or a portrait,
or every edge into a gradient or moving dashes. You say where the values are in
your data. The style draws them, also in PNG and SVG files.

```tsx
import { Graph } from '@graphspotlight/react'
import {
  createFlowEdgeVisual,
  createMetricCardVisual
} from '@graphspotlight/renderer'

type Page = { visitors: number; change: number; history: number[] }

const card = createMetricCardVisual<Page>({
  value: (node) => node.data?.visitors,
  change: (node) => node.data?.change,
  history: (node) => node.data?.history
})
const flow = createFlowEdgeVisual()
const visuals = { node: () => card, edge: () => flow }

const graph = {
  nodes: ['Search', 'Product page'].map((label, index) => ({
    id: label,
    label,
    data: { visitors: 48200, change: 0.08, history: [31, 38, 44, 48] },
    attributes: { 'graphora:nodeSize': { width: 190, height: 88 } },
    position: { x: index * 270, y: 0 }
  })),
  edges: [{ id: 'visit', source: 'Search', target: 'Product page' }]
}
const theme = {
  node: { shape: 'rounded-rect' },
  // The card shows the name itself.
  label: { visible: false }
} as const

export function Funnel() {
  return (
    <Graph
      graph={graph}
      visuals={visuals}
      theme={theme}
      style={{ height: 400 }}
    />
  )
}
```

Without React, pass the same object to `new CanvasGraphRenderer({ visuals })`.
Create a style once, outside of your component, and use it for all nodes. Return
another style, or `null` for the normal look, to treat some nodes differently:

```ts
const visuals = {
  node: ({ id }: { id: string | number }) => (id === 'Search' ? card : null)
}
```

Try all of them in Storybook:
<a href="/storybook/?path=/story/node-styles--pick-node-style" target="_self">node styles</a> and
<a href="/storybook/?path=/story/line-styles--pick-line-style" target="_self">line styles</a>.
<a href="/storybook/?path=/story/graph-builder--build-your-look" target="_self">Build your own look</a> combines
them with a layout and a color theme and gives you the code.

## Node styles

| Function                    | Shows                                                        |
| --------------------------- | ------------------------------------------------------------ |
| `createCardVisual`          | Name, second line, a colored tile and a status               |
| `createMetricCardVisual`    | A number, its change and a small trend line                  |
| `createFieldCardVisual`     | Rows of names and values, for example the columns of a table |
| `createProgressCardVisual`  | Name, percentage and a bar                                   |
| `createProgressRingVisual`  | One share as a ring                                          |
| `createActivityRingsVisual` | Up to four shares as rings in each other                     |
| `createPieVisual`           | Parts of a whole as a ring or a full pie                     |
| `createGaugeVisual`         | A value on a dial                                            |
| `createBarsVisual`          | A few values as bars                                         |
| `createSparklineVisual`     | A course over time as a line                                 |
| `createRadarVisual`         | Three or more ratings as a web                               |
| `createFillLevelVisual`     | How full something is, as liquid                             |
| `createAvatarVisual`        | A person as a picture or initials, with a status             |
| `createHeatTilesVisual`     | Many values as tiles of different strength                   |
| `createPulseVisual`         | Rings that spread out, for something that happens now        |

The drawing fills the node, so set the size on the node with
`graphora:nodeSize` or its `radius`. Cards need the shape `rounded-rect` or
`rect` and work best from 140 × 56. A card with rows needs the height of one row
times the number of rows plus 1.5. The other styles work best on circles with a
radius of 24 or more. The shape, size and outline of the node stay in charge of
clicks, edge ends and layouts.

A missing or invalid number is shown as missing and never as zero. A status is
always drawn with a symbol, so it does not depend on color alone.

`createAvatarVisual` takes its pictures from
[`createCanvasImageCache`](managed-visual-assets.md). Initials show until a
picture is loaded, when it fails and in SVG files.

## Edge styles

| Function                   | Draws                                                  |
| -------------------------- | ------------------------------------------------------ |
| `createGradientEdgeVisual` | A change from the color of one node to the other       |
| `createFlowEdgeVisual`     | Dashes that move toward the target                     |
| `createCometEdgeVisual`    | Bright dots with a tail that travel along the line     |
| `createTaperedEdgeVisual`  | A line that gets thinner toward the target             |
| `createDoubleEdgeVisual`   | Two parallel lines                                     |
| `createRoadEdgeVisual`     | A road with a center line                              |
| `createRailEdgeVisual`     | A railway line                                         |
| `createChevronEdgeVisual`  | Small arrows along the line, moving if you set `speed` |
| `createWaveEdgeVisual`     | A wave or a zigzag                                     |
| `createProgressEdgeVisual` | A line that is filled up to a share                    |
| `createNeonEdgeVisual`     | A bright line with a glow                              |

Color and width come from the edge, so selection and hover keep working. Set
`color` or `width` to a value or a function to change them. The styles follow
curves, loops, parallel edges and routed paths. For pipes, see
[Waterpipe edges](custom-canvas-visuals.md#waterpipe-edges).

## Use your colors

Without `palette`, a style picks light or dark colors from the background of the
graph. Pass `palette` to use your own. You can leave out any part:

```ts
const card = createMetricCardVisual<Page>({
  value: (node) => node.data?.visitors,
  palette: {
    colors: ['#0f766e', '#c2410c'],
    status: { good: '#15803d', warning: '#b45309', critical: '#b91c1c' },
    surface: {
      fill: '#ffffff',
      border: '#cbd5e1',
      text: '#0f172a',
      mutedText: '#475569'
    }
  }
})
```

Give colors as `#rrggbb`. `colors` keeps its order, so the same category has the
same color on every node.

## Motion

Flow, comets, pulse and, if you set `animated`, the liquid move. They stand
still when the visitor prefers reduced motion, and nothing is painted while the
page is hidden or no moving item is in view. Set `speed: 0` on a line or
`durationMs: 0` on a pulse to turn motion off. Give visitors a way to stop
motion that runs for longer than five seconds.

[`SlimGraph`](bundle-size.md) draws the moving styles without motion.

## Limits

- The [WebGL renderer](../guides/gpu.md#your-own-drawings-with-webgl) draws all
  edge styles, and node styles that stand still. For nodes that move, Canvas
  paints the whole frame.
- A moving line is drawn again for every frame. Thousands of them in view at once
  cost time on both renderers, so let only the important lines move.
- With reduced detail, for example far away in a large graph, nodes and edges
  get their normal look.
- After a change to values outside the graph data, call
  `renderer.invalidateVisuals()`.
- The text on a card is part of a picture. Keep the same facts in a list or
  table on the page for people who use a screen reader.

A download contains only the styles you import: about 3 KB for the first one,
minified and gzipped, and 9 KB for all of them.

## Build your own

A style is a normal [custom Canvas visual](custom-canvas-visuals.md). Three
optional parts help with your own:

- `body({ node })` lets the renderer paint the normal node, with its
  outline and glow, below your drawing. Return a `fill` or `stroke` to change
  its colors.
- `animated: true` asks for new frames while the item is in view.
- `frame.timeMs`, in the last argument of `draw` and `svg`, is the time of the
  motion. It stands still when motion is off.
