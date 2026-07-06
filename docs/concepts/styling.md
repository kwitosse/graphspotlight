# Styling

Graphora styling is renderer-owned and framework-agnostic. The engine combines
graph data, theme inputs, explicit item overrides, and interaction state into
resolved render snapshots.

## Theme And Style Helpers

`@graphora/renderer` exposes pure helpers:

- `resolveRenderTheme`
- `resolveNodeStyle`
- `resolveEdgeStyle`
- `resolveLabelStyle`
- `resolveInteractionStyles`
- `mergeInteractionRenderState`

The style priority order is:

1. built-in default theme tokens
2. user-provided theme overrides
3. explicit item style overrides
4. interaction overlays

Interaction overlays apply in this order: hover, focus, selection, active drag.
Later overlays win for the same property only.

## Theme Input

Pass theme and interaction style inputs through `createGraphEngine`:

```ts
const engine = createGraphEngine({
  graph,
  renderer,
  theme: {
    backgroundColor: '#f8fafc',
    node: { fill: '#94a3b8', radius: 18 },
    edge: { stroke: '#475569' },
    label: { visible: true }
  },
  interactionStyles: {
    hover: { node: { fill: '#38bdf8' } },
    selection: { node: { stroke: '#7c3aed', strokeWidth: 3 } }
  }
})
```

## Item Overrides

Graph data can opt into item-level style overrides with
`GRAPHORA_STYLE_ATTRIBUTE`:

```ts
import { GRAPHORA_STYLE_ATTRIBUTE } from '@graphora/renderer'

const graph = {
  nodes: [
    {
      id: 'api',
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: {
          fill: '#16a34a',
          radius: 24,
          label: { visible: true, fontSize: 14 }
        }
      }
    }
  ]
}
```

## V0.1 Style Surface

Nodes support fill, stroke, stroke width, radius, opacity, visibility, and label
style overrides.

Edges support stroke, stroke width, opacity, visibility, curved flag, arrow end
settings, and label style overrides.

Labels support fill, font family, font size, font weight, and visibility.

## Current Boundary

V0.1 styling is not a selector engine. Data-driven rule systems, palettes,
themes as plugins, custom renderers, label collision, wrapping, halos, and
level-of-detail styling are deferred.
