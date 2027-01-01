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
| First download with Vite, minified and gzipped            | 211 KB  | 199 KB      |

Sizes are without React and were measured with one component in an otherwise
empty app. Import only one of the two components. An app that uses both ships
the code of both.

Without React, pass `new SlimCanvasGraphRenderer()` from
`@graphspotlight/renderer` to `createGraphEngine` instead of
`new CanvasGraphRenderer()`. To keep every feature, pass
`new OnDemandCanvasGraphRenderer()`. The components use it, too. It loads edge
flow, style transitions and crossing jumps when you first turn them on.

## What loads later

[PDF export](pdf-export.md) is only part of apps that import it.

These parts of `Graph` load when an app first needs them, 75 KB in total:

| Part                                                                          | Loads when                              |
| ----------------------------------------------------------------------------- | --------------------------------------- |
| Automatic first layout                                                        | Nodes have no positions                 |
| [Route and label repair](../local-artifact-repair.md)                         | It first runs                           |
| [Edge flow](edge-flow.md), style transitions, line jumps                      | Your app sets options for one of them   |
| Tooltips and neighbor highlights                                              | `tooltip` or `highlightNeighbors` is on |
| Selecting with a rectangle or lasso                                           | `regionSelection` is on                 |
| [Overview of a large graph](../guides/large-graphs.md#start-with-an-overview) | `overview` is on                        |
| Images in nodes                                                               | A node style names an image             |
| Camera that follows new nodes                                                 | `followNewNodes` is on                  |
| Faster picking and labels in large graphs                                     | A graph has hundreds of items           |

What is on screen from the start, such as labels, icons and groups, is always
part of the first download.

This works in bundlers that split code, such as Vite, webpack, the Angular CLI
and esbuild with `splitting`. In the last two, a part loads at the start if your
app imports the root entry of its package, for example a layout from
`@graphspotlight/layouts`. Pass a `layout`, positions or `layout={null}` if you do
not want the request for the first layout.

A drag that starts before the code for `regionSelection` is there selects nothing
and reports a rejected region with the reason `loading`. `attachGraphInput` and
`createGraphInputController` from `@graphspotlight/interactions` have that code
from the start.

Options for edge flow, style transitions and line jumps take effect a moment
after you set them for the first time, and invalid ones are reported as an
uncaught error. If you export an image right away, create
the renderer with `new CanvasGraphRenderer()`, which has everything from the
start.

## How the size is kept in check

`pnpm bundle:size` measures both components with Vite and esbuild. The unit tests
fail when one of them exceeds its limit in `scripts/bundle-size.mjs`, or when the
sizes on this page are out of date.
