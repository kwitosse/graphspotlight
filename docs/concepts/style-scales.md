---
title: Color and Size Scales With a Legend
description: Map numbers or categories to node and edge colors and sizes, and build a legend from the same mapping.
---

# Style scales and legends

Map numbers or categories to colors and sizes and build a matching legend. The
scale and its legend model share one mapping; your application renders the legend.

Use the pure renderer scale helpers inside engine style rules. See also
[visual recipes and overrides](../guides/layout-lab.md#choose-and-override-a-visual-recipe).

```ts
import {
  createCategoricalStyleScale,
  createRadiusStyleScale
} from '@graphspotlight/renderer'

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
engine.setStyleRules({
  nodes: [
    {
      id: 'service-metrics',
      appearance: (node) => ({
        node: {
          fill: colors.map(node.data?.kind),
          radius: sizes.map(node.data?.load)
        }
      })
    }
  ]
})
// Render colors.legend and sizes.legend with app-owned accessible HTML.
```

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

Each frozen legend entry contains `kind`, `input` and `output`. Numeric legends
sample domain endpoints and the transformed midpoint, then include a missing
entry. These are reference samples, not data histogram bins. All legend outputs
equal `scale.map(entry.input)`; the missing entry uses `input: null`.
Configuration is copied when constructing the scale. To change a palette,
construct another scale and replace/refresh the engine rule.

Legend values describe base styles. Explicit item styles, selection, focus and
highlight may override these values under the existing style-priority contract.
Do not claim a legend captures those app-specific overrides automatically.
