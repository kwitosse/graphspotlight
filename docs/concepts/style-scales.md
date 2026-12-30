---
title: Color and Size Scales With a Legend
description: Map numbers or categories to node and edge colors and sizes, and show a legend that highlights and hides what it explains.
---

# Style scales and legends

Map numbers or categories to colors and sizes, and explain them with a legend.
Both use the same scale, so they always match.

```tsx
import { Graph, GraphLegend } from '@graphspotlight/react'
import {
  createCategoricalStyleScale,
  createRadiusStyleScale
} from '@graphspotlight/renderer'

interface Service {
  kind?: string
  load: number
}
const graph = {
  nodes: [
    { id: 'orders', label: 'Orders', data: { kind: 'api', load: 80 } },
    { id: 'users', label: 'Users', data: { kind: 'api', load: 30 } },
    { id: 'sales', label: 'Sales', data: { kind: 'database', load: 55 } }
  ],
  edges: [
    { id: 'orders-users', source: 'orders', target: 'users' },
    { id: 'orders-sales', source: 'orders', target: 'sales', label: 'planned' }
  ]
}

const colors = createCategoricalStyleScale({
  categories: ['api', 'database'],
  colors: ['#2563eb', '#059669'],
  missing: '#64748b'
})
const sizes = createRadiusStyleScale({
  domain: [0, 100],
  range: [8, 32],
  missing: 8,
  encoding: 'area'
})
const styleRules = {
  nodes: [
    {
      id: 'service-metrics',
      appearance: (node: { data?: Service }) => ({
        node: {
          fill: colors.map(node.data?.kind),
          radius: sizes.map(node.data?.load)
        }
      })
    }
  ]
}

export function ServiceMap() {
  return (
    <Graph graph={graph} styleRules={styleRules} style={{ height: 480 }}>
      <GraphLegend<Service>
        sections={[
          {
            title: 'Kind',
            scale: colors,
            nodeValue: (node) => node.data?.kind
          },
          { title: 'Load', scale: sizes }
        ]}
      />
    </Graph>
  )
}
```

## Show a legend

To let people choose what colors and sizes show, use
[`GraphStylePicker`](../guides/explore.md#color-and-size-by-data). It makes the scales
and the legend for you.

`GraphLegend` sits in the top right corner. Change that with `position`. Pointing
at an entry highlights its nodes or edges, and a click hides them. Tab, Enter and
Space do the same. Hidden nodes keep their places.

- `nodeValue` returns the value that you pass to `scale.map` and connects the
  entries of a categorical scale with their nodes. Use `edgeValue` for a scale of
  edges. The legend then shows lines.
- A scale of numbers shows its lowest, middle and highest value. With `nodeValue` or
  `edgeValue`, a scale from one color to another also has two handles. They hide what
  is outside, and pointing at the scale highlights items with about that value.
  `labels` translates the names of the handles.
- "Other" or "No value" appears when the graph has such a node or edge.
- `format` returns the text of a value, for example a translation. It gets `null`
  for "Other" and "No value".
- `items` adds your own entries, with or without a scale:

```tsx
const lines = {
  title: 'Calls',
  items: [
    {
      label: 'Planned',
      color: '#64748b',
      dashed: true,
      edge: (edge: { label?: string }) => edge.label === 'planned'
    }
  ]
}
```

An entry takes `color`, `size`, `dashed` for edges, and `node` or `edge` to tell
what belongs to it. Without `node` or `edge` it only explains. Your entries do not
style the graph, so give the edges the same look with a style rule.

You can write the functions inline. What a person has hidden stays hidden when the
data or the options change. Removing the legend shows everything again. A saved
view and an exported image do not contain the legend, but the image leaves out what
is hidden. To place the legend outside the graph, pass the view from `onReady` as
`view`.

On a phone, a legend that would cover much of the graph starts as a button with its
name. A tap opens it.

Vue has `GraphLegend`, Svelte `GraphLegend` and Angular `graphspotlight-legend`
with the same inputs. Without a component, give the engine an empty element:

```ts
import { attachGraphLegend } from '@graphspotlight/engine'

const legend = attachGraphLegend(element, engine, {
  sections: [{ title: 'Kind', scale: colors, nodeValue: (n) => n.data?.kind }]
})
legend.update({ sections: [{ title: 'Load', scale: sizes }] })
// Removes it.
legend()
```

To draw your own legend, read `colors.legend` and `sizes.legend`.

## Choose a scale

`createNumericStyleScale` maps a metric to a number; `createColorStyleScale`
interpolates six-digit sRGB hex channels. Both numeric and color helpers accept
`transform: 'log'` for strictly positive domains. Numeric and radius scales
clamp by default; numeric extrapolation is explicit with `clamp: false`.
Color scales always clamp. Logarithmic nonpositive inputs and nonnumeric,
missing or nonfinite values use the configured `missing` appearance.

Radius encoding defaults to linear **area**, so twice the encoded metric span
does not double the radius. Choose `encoding: 'radius'` for linear radius.
The custom-styles example uses radius encoding to preserve its existing load
display. Color interpolation is not perceptually uniform and does not parse
arbitrary CSS colors. Ordinal scales require explicit unique string categories;
unknown categories never change the mapping.

Each frozen entry of `scale.legend` contains `kind`, `input` and `output`. Numeric legends
sample domain endpoints and the transformed midpoint, then include a missing
entry. These are reference samples, not data histogram bins. All legend outputs
equal `scale.map(entry.input)`; the missing entry uses `input: null`.
Configuration is copied when constructing the scale. To change a palette,
construct another scale and replace/refresh the engine rule.

Legend values describe base styles. Explicit item styles, selection, focus and
highlight may override these values under the existing style-priority contract.
The legend does not show those overrides.
