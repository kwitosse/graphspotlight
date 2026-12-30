---
title: Which graph layout answers which question
description: One small dataset drawn as a hierarchy, force layout, rings, circle and grid. What each layout shows, what it hides, and when the usual choice is wrong.
date: 2026-12-23
topic: Layouts
cover: /blog/media/choosing-a-graph-layout/cover.webp
coverAlt: The same 18 nodes drawn four times, as a hierarchy, a force layout, rings and a circle. The Orders node and its links are marked green in each drawing.
---

A colleague asks what breaks if the Orders table is late. You have the data, so you draw it as a graph, and the answer still takes a minute of following lines. The links are all there. The layout was made for a different question.

A layout decides what position means. In one drawing, further right means later. In another, further out means more steps away. In a third, position means nothing at all, and readers will still try to find a meaning in it.

Here is one dataset in five layouts. It is an invented reporting pipeline with 18 nodes: four sources feed six tables, the tables feed four models, and the models feed four reports. Switch the layout and follow Orders, or click another node.

```demo
{ "src": "/blog/demos/layout-switch/index.html", "title": "The same 18 nodes and 21 links in five layouts.", "height": 620, "phoneHeight": 720 }
```

## Hierarchy: what comes before and after?

The arrows run from left to right, so everything that needs Orders is to its right. Follow the lines and you reach eight nodes: all four models and all four reports. For "what breaks if this is late", start here.

You lose closeness. Nodes in the same column can look like a group, although all they share is a similar place in the flow.

## Force: what belongs together?

A force layout pulls linked nodes together and pushes all others apart. Payments, Charges and Refunds end up as a small loop at the edge, attached to the rest only through Revenue.

Read distance with care. Tickets sits right next to Orders and has no link to it. The line from Orders to Ad return even passes behind Tickets. Orders and Revenue are linked, and their line is the longest in the drawing. Direction is gone too: the reports are scattered around the outside, and only the arrows tell you what comes first.

## Rings: how far is it from here?

Rings put one node in the center and every other node on a ring by its number of steps. Around Orders there are 5 nodes at one step, 9 at two and 3 at three. This suits questions with a starting point, such as "what is close to this table?".

Upstream and downstream now share a ring: Shop feeds Orders, Revenue uses it, and both are one step away. The drawing also belongs to its center. Mark another node in the demo and nearly everything moves. Within a ring, position has no meaning, so the layout is free to put linked nodes close together. That leaves almost no crossings here. The faint circles are drawn by the demo.

## Circle: is there an order to go around?

A circle treats all nodes alike and places them in the order of the list. For this pipeline that is a poor fit. Neighbors on the circle are often not linked, and the lines fill the middle. It can still show which nodes have many links. Its best use comes further down.

## Grid: where is the thing I am looking for?

A grid is an inventory. Names line up and are easy to scan. Links suffer: on a wide screen, the line from Shop to Orders runs behind Payments, Ads and Support, as if all five were a chain. Use a grid when the nodes matter more than the links, and consider hiding the links until a node is selected.

## When the usual choice is wrong

For a process, most people reach for a flowchart from left to right. Take an invented buying cycle with eight steps, in which Review leads back to Plan.

![Left: eight steps in a line from Plan to Review, with one long line running back to Plan. Right: the same steps as an even circle.](/blog/media/choosing-a-graph-layout/cycle.webp 'The same eight steps and eight links. The hierarchy adds a beginning and an end that the data does not have.')

A hierarchy needs a first column, so it has to break the loop somewhere. Review and Plan are direct neighbors in the process and end up at opposite ends of the drawing. The link that makes it a cycle looks like an exception. The circle shows eight equal steps and no start.

This works because the list was already in the order of the process. With the same steps sorted by name, the circle had five crossings where there had been none.

## Decision table

| The reader asks                              | Start with        | Watch out for                            |
| -------------------------------------------- | ----------------- | ---------------------------------------- |
| What comes before or after this?             | Hierarchy         | Cycles: some arrows must point backwards |
| What belongs together?                       | Force             | Close does not always mean linked        |
| How far is everything from this node?        | Rings             | Upstream and downstream look alike       |
| What are the steps of this loop?             | Circle            | The list must be in the right order      |
| Is this item here, and where?                | Grid              | Lines can run behind other nodes         |
| Who is linked to whom, with very many links? | A table or matrix | Paths are hard to follow                 |

If readers ask two of these questions, offer two layouts and keep the selected node marked, so that they can find their place again.

## Switch the layout in code

This is the React version with GraphSpotlight, the library behind this blog:

```tsx [ReportingPipeline.tsx]
import { useState } from 'react'
import { Graph } from '@graphspotlight/react'
import type { RawGraph } from '@graphspotlight/react'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createRadialLayout
} from '@graphspotlight/layouts'

const layouts = {
  hierarchy: createHierarchicalLayout({ direction: 'LR', rankSpacing: 160 }),
  force: createForceLayout({ spacing: 'labels' }),
  rings: createRadialLayout({ rootId: 'Orders', ringGap: 80 }),
  circle: createCircularLayout({ radius: 240 }),
  grid: createGridLayout({ columns: 6 })
}
type LayoutName = keyof typeof layouts

const fit = { padding: 32, extent: 'rendered' } as const
const marked = { selectedNodeIds: ['Orders'] }

export function ReportingPipeline({ data }: { data: RawGraph }) {
  const [name, setName] = useState<LayoutName>('hierarchy')
  return (
    <>
      <select
        aria-label="Layout"
        value={name}
        onChange={(event) => setName(event.target.value as LayoutName)}
      >
        {Object.keys(layouts).map((key) => (
          <option key={key}>{key}</option>
        ))}
      </select>
      <Graph
        graph={data}
        layout={layouts[name]}
        fitToViewOnLayout={fit}
        selection={marked}
        ariaLabel="Reporting pipeline"
        style={{ width: '100%', height: 480 }}
      />
    </>
  )
}
```

`extent: 'rendered'` includes node sizes and names when the view is fitted, so names at the edge are not cut off. The selection survives the switch.

Here the nodes jump to their new places. If you use the engine without React, you can let them move, which makes it easier to keep an eye on one of them:

```ts [switch-layout.ts]
import type { GraphEngine } from '@graphspotlight/engine'
import type { GraphLayout } from '@graphspotlight/layouts'

export async function switchLayout(engine: GraphEngine, layout: GraphLayout) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const result = await layout.run(engine.viewSnapshot())
  await engine.animateLayoutResult(result, {
    durationMs: still ? 0 : 900,
    fitToView: { padding: 32, extent: 'rendered' }
  }).finished
}
```

The moving version respects the reduced motion setting. If a node is removed while the layout is being calculated, the engine throws an error, so handle that if your data is live.

## What no layout fixes

**Too many links.** We put 80 random links between the same 18 nodes, 20 times over. The best of the five layouts still had between 255 and 328 crossings. Filter the links, group nodes, or use a matrix, which GraphSpotlight does not draw.

**The order of your data.** We listed the pipeline in 200 random orders. The force layout ended up with between 0 and 25 crossings, the hierarchy with between 2 and 7. Only the rings came out the same every time. The same input gives the same picture, so sort your data before you pass it in. A force layout also starts from positions the nodes already have, so running it after another layout can give a different result.

**Names.** A layout places nodes, and names need space too. The demo has its own code that looks for a free side for each name. By default, a name that would overlap another one is left out. In the React example above, drawn 800 pixels wide, that happened to Charges in the circle.

These are results for one small, made-up graph. Try two or three layouts with your own data and a real question before you settle on one.

## Try it

GraphSpotlight is in public alpha under the MIT license, and its APIs can change. For React, run `npm install @graphspotlight/react @graphspotlight/layouts` and start with the [React starter](/docs/getting-started/react.html). The [layout guide](/docs/guides/layouts.html) lists all built-in layouts and their options, and [structural layouts](/docs/concepts/structural-layouts.html) covers trees, rings and fixed stages.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
