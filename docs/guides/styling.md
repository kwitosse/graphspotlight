# Style a graph from data

Use a theme for graph-wide defaults and `GRAPHORA_STYLE_ATTRIBUTE` for a node or
edge that needs a data-driven override. Interaction styles provide consistent
feedback for hover, focus, selection, highlight, dimming, and drag.

[Open the live custom styles example](../../vanilla/custom-styles/index.html) or
[view its deployed source](../../source/examples/vanilla/custom-styles/src/main.ts).

## Set the base theme

Pass the theme when the engine is created or through the React `Graph` prop:

```ts
const theme = {
  backgroundColor: '#f8fafc',
  node: {
    fill: '#2563eb',
    stroke: '#1e3a8a',
    strokeWidth: 2,
    radius: 20
  },
  edge: {
    stroke: '#64748b',
    strokeWidth: 2,
    arrow: { end: true, size: 8 }
  },
  label: {
    fill: '#0f172a',
    fontSize: 13,
    fontWeight: '500'
  }
}

const engine = createGraphEngine({ graph, renderer, layout, viewport, theme })
```

`GRAPHORA_LIGHT_THEME` and `GRAPHORA_DARK_THEME` are immutable presets exported
by `@graphora/renderer`. There is no runtime theme setter; replace the owning
engine or React configuration when the theme changes.

## Override individual nodes and edges

```ts
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphora/renderer'

const graph = {
  nodes: [
    {
      id: 'gateway',
      label: 'Gateway',
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'rounded-rect',
          fill: '#0f766e',
          radius: 26
        }
      }
    },
    { id: 'orders', label: 'Orders' }
  ],
  edges: [
    {
      id: 'gateway-orders',
      source: 'gateway',
      target: 'orders',
      directed: true,
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          shape: 'curve',
          stroke: '#0f766e',
          strokeWidth: 3,
          arrow: { end: true, size: 10 },
          label: { visible: true, fontWeight: '700' }
        }
      }
    }
  ]
}
```

Built-in node shapes are `circle`, `square`, `diamond`, and `rounded-rect`.
Edges support `line` and `curve`. Node size is currently radius-based; arbitrary
width and height, images, icons, and custom visual callbacks are outside the
current renderer surface.

## Make interaction feedback visible

```ts
const interactionStyles = {
  hover: { node: { stroke: '#0284c7', strokeWidth: 4 } },
  selection: {
    node: { stroke: '#7c3aed', strokeWidth: 5 },
    edge: { stroke: '#7c3aed', strokeWidth: 4 }
  },
  highlight: {
    node: { opacity: 1 },
    edge: { stroke: '#0f766e', strokeWidth: 4 }
  },
  dimmed: {
    node: { opacity: 0.2 },
    edge: { opacity: 0.12 }
  }
}

const engine = createGraphEngine({
  graph,
  renderer,
  layout,
  viewport,
  interactionStyles
})
```

Resolution order is built-in defaults, theme overrides, item overrides, then
interaction overlays. Within interaction overlays, later active states win in
this order: dimmed, highlight, hover, focus, selection, drag. Shape and curve
geometry remain stable while overlays are active.

The current model is a compact set of properties, not a selector or stylesheet
engine. See `RenderThemeInput`, `InteractionStyleInput`, and the resolved style
types in the [renderer API](../api/reference/modules/_graphora_renderer.html).
