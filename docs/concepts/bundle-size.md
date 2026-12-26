---
title: Bundle Size of the React Graph Component
description: How much the Graph component adds to a download, what the smaller SlimGraph leaves out and which parts load later.
---

# Ship a smaller download

Use `SlimGraph` when your React app does not need export, edge animation or
crossing jumps. It takes the same props as `Graph` and draws the same picture.

```tsx
import { SlimGraph, type GraphProps } from '@graphspotlight/react'

export function ServiceMap({ graph }: Pick<GraphProps, 'graph'>) {
  return <SlimGraph graph={graph} style={{ height: 400 }} />
}
```

<a href="/storybook/?path=/story/slim-graph--use-slim-graph" target="_self">Try the slim graph</a>.

## What is left out

| Feature                                                   | `Graph` | `SlimGraph` |
| --------------------------------------------------------- | ------- | ----------- |
| Selection, dragging, zoom, layouts, labels, custom marks  | Yes     | Yes         |
| [Image](bitmap-export.md) and [SVG export](svg-export.md) | Yes     | No          |
| [Edge flow](edge-flow.md)                                 | Yes     | No          |
| Style transitions                                         | Yes     | No          |
| Edge crossing jumps                                       | Yes     | No          |
| First download with Vite, minified and gzipped            | 140 KB  | 119 KB      |

Sizes are without React and were measured with one component in an otherwise
empty app. Import only one of the two components. An app that uses both ships
the code of both.

Without React, pass `new SlimCanvasGraphRenderer()` from
`@graphspotlight/renderer` to `createGraphEngine` instead of
`new CanvasGraphRenderer()`.

## What loads later

[PDF export](pdf-export.md) is only part of apps that import it.

The automatic first layout and the
[route and label repair](../local-artifact-repair.md) load when they first run.
This works in bundlers that split code, such as Vite, webpack, the Angular CLI
and esbuild with `splitting`. In the last two, both load at the start if your app
imports a layout from `@graphspotlight/layouts`. Pass a
`layout`, positions or `layout={null}` if you do not want the extra request.
