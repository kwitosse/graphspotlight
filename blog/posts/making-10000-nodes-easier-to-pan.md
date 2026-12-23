---
title: Making 10,000 nodes easier to pan
description: Why panning a large Canvas graph was slow, what we changed, one attempt that made it worse, and which cases are still slow.
date: 2026-12-23
topic: Performance
cover: /blog/media/making-10000-nodes-easier-to-pan/cover.webp
coverAlt: A synthetic graph of 10,000 nodes in eight colored clusters, drawn as fine branching lines that spread out from a shared center.
---

Drag a graph with a few hundred nodes and it follows the pointer. Drag one with 10,000 nodes and 30,000 edges, and you may notice that the picture lags behind your hand. In our Canvas renderer, that drag reached the screen about 33 times per second in the simplest case, and 18 times with labels and arrows switched on.

GraphSpotlight is a TypeScript library that draws node-link graphs in the browser. Here is where the time went, what we changed for alpha.2, and what is still slow.

All measurements in this post come from development builds made before alpha.2 was finished. The published version may give different numbers. We plan to measure again with alpha.3 and will update the post then.

## A pan changes almost nothing

An edge is more than two node positions. Before the renderer can draw it, it has to find the point where the line leaves one node's outline and the point where it meets the other. It also works out curves for parallel edges, loops, the arrowhead and a bounding box. We call this resolving the edge.

The result was stored in screen pixels. That was the problem: every camera change gave new pixel coordinates, so every camera change resolved all 30,000 edges again. While you drag, that is once per frame, for a graph in which nothing has moved.

For a straight line, a pan only adds an offset, and a zoom only scales and shifts. Canvas can do both with a transform.

## Moving the old shapes

The renderer now remembers the edges from the last full pass, together with the camera they were made for. When only the camera changes, it computes the difference between the two cameras. In this excerpt, `from` is the remembered camera and `to` the current one:

```ts [packages/renderer/src/camera-scene.ts]
const scale = to.zoom / from.zoom
const x =
  to.width / 2 -
  (from.width / 2) * scale +
  (from.center.x - to.center.x) * to.zoom
```

`y` works the same way. The three numbers go into the Canvas transform, and the old shapes land in the right place.

Some sizes must not scale. Arrowheads keep their size in pixels, so only their tip moves with the camera. Some whole shapes also depend on the zoom level: curves, self-loops, the short stubs at explicit anchor points, and bar-shaped ends. After a zoom, those edges are resolved again, along with any others between the same two nodes. If they are more than half of the graph, the renderer does the full pass, because two partial passes would cost more.

The full pass also comes back when the camera is very far from the remembered one, since Canvas coordinates lose precision. Below 1,000 edges we don't use the shortcut.

To check this, a test records every stroke and fill after a pan or zoom and compares its position and style with a renderer that starts at that camera. One case takes 40 small steps in a row, to catch errors that add up.

## Arrowheads were the next problem

Without labels and arrows, panning went from 33 to 89 updates per second. With them, it went from 18 to only 41. We measured the two separately: labels alone reached 92, arrows alone 41. The arrows were holding it back.

The renderer drew a line, then its arrowhead, then the next line, and so on. With 30,000 edges, that is a lot of switching between stroking and filling. We made two changes:

- Arrowheads wait until the color or opacity changes, and are then painted together, after their lines. Layers of one color and opacity blend to the same result in any order, so the picture stays the same.
- Lines that miss the visible area are skipped. A diagonal line's bounding box can overlap the screen while the line itself passes a corner, so the check now tests the line. Arrowheads whose tip is off screen are skipped too.

Panning went from 41 to 75 updates per second, zooming from 36 to 53.

## The attempt that made it worse

If painting arrowheads one after another helps, putting many of them into a single path should help more: one `fill()` call for 16 or 512 arrowheads in place of one call each.

Panning dropped from 41 to 10 updates per second, with both group sizes.

The edges in our test are half transparent. Overlapping arrowheads in one path would blend as a single layer and look different, so the experiment also had to sort them into groups without overlap. We did not measure how much of the loss came from the sorting and how much from filling the larger paths. We dropped the idea and kept the separate fills.

## The numbers

All values come from one Mac (Apple M5, 24 GB, Chrome 159, on mains power, with other apps open) on 23 December 2026. The window was 1280 by 800 at twice the pixel density. The graph is synthetic, with three edges per node.

![Six round clusters of colored nodes arranged in a ring, joined by wide gray bands of thousands of overlapping lines](/blog/media/making-10000-nodes-easier-to-pan/test-scene.webp 'The test graph with 10,000 nodes and 30,000 edges. It is built to be heavy, not to be read.')

_Before_ is our main branch plus an unrelated input fix. It is not a published version. _After_ is the first round of changes, without the arrowhead work. Each value is the median of five runs. About 100 updates per second was the limit of this setup, so values close to it are ties.

**10,000 nodes, no labels, no arrows**

| Renderer       | First image, ms | Pan, updates/s | Zoom, updates/s |
| -------------- | --------------: | -------------: | --------------: |
| Canvas, before |             234 |             33 |              40 |
| Canvas, after  |             170 |             89 |              71 |
| WebGL, before  |             227 |             94 |              56 |
| WebGL, after   |             166 |             94 |             100 |
| Sigma 4.1.4    |             156 |             94 |              99 |

**10,000 nodes, labels and arrows on**

| Renderer       | First image, ms | Pan, updates/s | Zoom, updates/s |
| -------------- | --------------: | -------------: | --------------: |
| Canvas, before |             267 |             18 |              17 |
| Canvas, after  |             202 |             41 |              36 |
| WebGL, before  |             239 |             93 |              25 |
| WebGL, after   |             189 |             94 |              98 |

Canvas is the default renderer. WebGL is a separate, optional package. It already kept its data on the graphics card during a pan, but rebuilt it on every zoom. Now it keeps it for both.

We included Sigma, an established WebGL library for large graphs, as a reference point. It showed its first image slightly sooner than either of our renderers. We ran it only without labels and arrows, so there is no Sigma row in the second table.

The arrowhead work was measured afterwards on the same Mac, with 10,000 nodes, labels and arrows, and the median of three runs of two seconds each:

| Canvas renderer                      | First image, ms | Pan, updates/s | Zoom, updates/s |
| ------------------------------------ | --------------: | -------------: | --------------: |
| Before the arrowhead work            |             200 |             41 |              36 |
| Painted together, off-screen skipped |             195 |             75 |              53 |
| 16 arrowheads per path (dropped)     |             202 |             10 |              41 |
| 512 arrowheads per path (dropped)    |             202 |             10 |              43 |

At 100 and 500 nodes, panning and zooming ran near the limit before and after. Graphs of that size gain little from this work. We have not measured the published alpha.2, other machines or other browsers.

## What is still slow

Canvas with labels and arrows at 10,000 nodes is still below the limit, most of all while zooming.

Several features need the edges at their exact screen position in every frame. With any of these switched on, the renderer still resolves everything on each camera change:

- labels on edges, or the `placement` label mode, which searches for free space
- moving dots along edges and animated style changes
- jumps where edges cross
- custom drawing for nodes or edges

If you need many arrows on a very large graph, try the WebGL renderer:

```sh
npm install @graphspotlight/react @graphspotlight/renderer-webgl
```

```tsx [LargeGraph.tsx]
import { Graph, type GraphProps } from '@graphspotlight/react'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

// Outside the component, so that a render does not create a new renderer.
const webgl = () => createGraphRenderer({ renderer: 'webgl' })

export function LargeGraph({ graph }: Pick<GraphProps, 'graph'>) {
  return (
    <Graph
      graph={graph}
      rendererFactory={webgl}
      style={{ width: '100%', height: 600 }}
      ariaLabel="Large graph"
    />
  )
}
```

It has no custom drawing, moving dots or crossing jumps, and a frame with visible dashed lines is drawn by Canvas. The [GPU guide](/docs/guides/gpu.html) lists the differences.

## Try it on your graph

One Mac says little about your users' devices, so measure with your own data. The [React starter](/docs/getting-started/react.html) gets you to a first graph. GraphSpotlight is a public alpha under the MIT license, and its APIs can still change.

_Drafted with AI assistance. The numbers come from the runs described above, and the code sample was run before publishing._
