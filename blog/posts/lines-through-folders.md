---
title: Drawing 1,356 imports without a hairball
description: Put files into the circles of their folders and let import lines travel through those folders. A short route function, a live comparison and its limits.
date: 2026-12-24
topic: Techniques
cover: /blog/media/lines-through-folders/cover.webp
coverAlt: Files of a repository as colored circles inside the round areas of their packages. Bundles of thin lines run between the packages core, engine, renderer, layouts and interactions.
---

Draw the imports of a real codebase and you usually get a ball of lines. Each line is correct, and together they say nothing. A force layout makes it worse in one respect: it ignores the folders, which are the one structure that everybody on the team already knows.

This post shows another way to draw it. Files are circles inside the circles of their folders, and a line does not go straight to its target. It travels through the folders that both files are in. The code in our repository makes a good test: 325 files with 1,356 imports between them.

```demo
{ "src": "/blog/demos/folder-routes/index.html", "title": "325 files with straight lines or lines through their folders", "height": 600, "phoneHeight": 520 }
```

Switch to **Straight** and look at the area between `core` and `renderer`. Straight lines cross everything in between, including files that have nothing to do with them. Through the folders, the same lines form a few strands, and you can see which packages talk to each other. Positions, colors and the number of lines are the same in both views.

## Give every folder a place

The positions come first. Each file becomes a circle whose size grows with its lines of code. The files of a folder are packed closely together, a circle is drawn around them, and that circle is packed into the next folder in the same way. In the end every file and every folder has a position.

GraphSpotlight has no built-in layout for nested circles. The example brings its own in [one file with less than 300 lines](https://github.com/kwitosse/graphspotlight/blob/main/examples/react/repo-map/src/pack.ts), and `layout={null}` tells the `Graph` component to use the positions in the data. Any other nested layout works too, as long as you know the middle of each folder.

## Send each line through its folders

The route from one file to another is the way you would walk through a file tree: up to the first folder that contains both, then down to the target.

```ts [routes.ts]
export type Point = { x: number; y: number }

const folderOf = (path: string) =>
  path.slice(0, Math.max(0, path.lastIndexOf('/')))

function parentsOf(path: string): string[] {
  const parents: string[] = []
  for (let at = folderOf(path); at; at = folderOf(at)) parents.push(at)
  return [...parents, '']
}

/** `places` holds the middle of every file and folder, by path. */
export function routeThrough(
  source: string,
  target: string,
  places: ReadonlyMap<string, Point>,
  strength = 0.72
): Point[] {
  // Inside one folder there is nothing to follow.
  if (folderOf(source) === folderOf(target)) return []
  const up = parentsOf(source)
  const down = parentsOf(target)
  const shared = up.find((folder) => down.includes(folder))!
  const way = [
    source,
    ...up.slice(0, up.indexOf(shared) + 1),
    ...down.slice(0, down.indexOf(shared)).reverse(),
    target
  ].flatMap((path) => places.get(path) ?? [])

  const from = way[0]!
  const to = way[way.length - 1]!
  return way
    .map((point, index) => {
      const share = index / (way.length - 1)
      const straight = {
        x: from.x + (to.x - from.x) * share,
        y: from.y + (to.y - from.y) * share
      }
      return {
        x: strength * point.x + (1 - strength) * straight.x,
        y: strength * point.y + (1 - strength) * straight.y
      }
    })
    .slice(1, -1)
}
```

The second half matters as much as the first. With `strength` at 1, every line passes exactly through the middle of each folder, and lines that share a folder can no longer be told apart. At 0 they are straight again. A value in between keeps related lines close and still shows that they are separate. We settled on 0.72 by eye.

The idea is not ours. Danny Holten described it in 2006 as hierarchical edge bundling, and it fits every graph whose nodes already belong to a tree: folders, departments, network sites.

## Hand the route to the graph

The `edgeAnchors` prop takes a function that returns points for a line. The renderer draws the line through them.

```tsx [ImportMap.tsx]
import type { RawGraph } from '@graphspotlight/core'
import type { GraphEdgeAnchorResolver } from '@graphspotlight/engine'
import { Graph } from '@graphspotlight/react'
import { useMemo } from 'react'
import { routeThrough, type Point } from './routes'

type Props = { graph: RawGraph; places: ReadonlyMap<string, Point> }

export function ImportMap({ graph, places }: Props) {
  const edgeAnchors = useMemo<GraphEdgeAnchorResolver>(
    () =>
      ({ edge }) => ({
        waypoints: routeThrough(
          String(edge.source),
          String(edge.target),
          places
        )
      }),
    [places]
  )
  return (
    <Graph
      graph={graph}
      layout={null}
      fitToViewOnLayout={{ padding: 16 }}
      edgeAnchors={edgeAnchors}
      ariaLabel="Imports between files"
      style={{ width: '100%', height: 600 }}
    />
  )
}
```

Here the node IDs are the file paths, and `edgeAnchors` is created once, so the routes are not worked out again on every render. The lines have visible corners with these few points. The demo turns them into a smooth curve first, with the `smooth` function at the end of the file linked above.

Two smaller things help. The lines are thin and mostly transparent, so a strand gets darker where many of them run together. And the folders are drawn in a [canvas layer](/docs/concepts/custom-layers.html) behind the graph, so they are part of the picture without being nodes.

## What gets lost

A strand shows that two folders are connected. It does not show which file belongs to which file, because the lines lie on top of each other. That makes it a good overview and a bad answer to "what breaks if I change this?"

The [repository map](/react/repo-map/index.html) therefore answers the second question on a click. It lights up the files that import the selected one, then the files that import those, and fades the rest. Everything it counts is an upper limit, since a small change often stops earlier.

There are other limits:

- **Folders have to mean something.** If all files are in one `src` folder, no line has anything to follow.
- **The middle fills up.** Lines between top-level folders all pass near the center, whatever happens to be there. In our map that is the `engine` package.
- **Direction is hard to see.** We left the arrowheads out because hundreds of them hide the lines. Color shows the package a line starts in.

For graphs without a tree, there is [edge bundling](/docs/concepts/edge-bundling.html), which groups long lines by where they start and end.

## Try it on your code

The map opens any public GitHub repository, or a folder from your computer that stays in your browser. If you want to find import cycles in your own TypeScript project and build the page yourself, start with the [import graph tutorial](/blog/typescript-import-graph/index.html). GraphSpotlight is a public alpha, and its API can still change.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
