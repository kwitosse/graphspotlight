---
title: Replay a growing graph without moving it
description: When the whole history is known, arrange it once and reveal it step by step. With code, a live comparison and a replay of a coding agent at work.
date: 2026-12-24
topic: Techniques
cover: /blog/media/replay-a-growing-graph/cover.webp
coverAlt: A finished run of a coding agent as a graph. One line of steps leads from the task to the result, two subagents branch off above and below, and thin lines connect the steps to the files they read or changed.
---

A build, an incident, a workflow, the run of a coding agent: many graphs come with a history, and playing it back explains more than the finished picture. The obvious way is to add a node, run the layout and draw. It has a flaw that you notice at once when you try to follow it.

```demo
{ "src": "/blog/demos/growing-graph/index.html", "title": "A growing graph, arranged again at every step or only once", "height": 600, "phoneHeight": 640 }
```

Press **Play** and keep your eyes on node 3. In the upper graph it changes its place several times, although nothing about it has changed. Later steps need room, so the layout moves the earlier ones. In this small made-up run, 12 moves of known nodes happen before it ends. In the lower graph there are none.

In a replay, these moves are unnecessary. You already know everything that will happen.

## Arrange first, hide second

Give the layout the finished graph. Then hide everything that has not happened yet. A step no longer adds a node. It makes one visible that had its place all along.

```ts [replay.ts]
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

type Step = { order: number }

export async function createReplay(
  container: HTMLElement,
  graph: RawGraph<Step>
) {
  let shown = 1
  const engine = createGraphEngine<Step>({
    graph,
    layout: createHierarchicalLayout<Step>({ direction: 'LR' }),
    renderer: new CanvasGraphRenderer<Step>()
  })
  engine.mount(container)

  // Nothing is hidden yet, so every step gets its final place.
  await engine.runLayout()
  engine.fitToView({ padding: 24 })

  engine.setViewFilters([
    {
      id: 'started',
      kind: 'node-filter',
      predicate: ({ data }) => data!.order < shown
    }
  ])

  return {
    show(count: number) {
      shown = count
      engine.refreshView()
    },
    destroy: () => engine.destroy()
  }
}
```

The order of these calls is the whole trick. A layout only sees what the filters let through, so it has to run before the filter is installed. The same goes for the camera: fitted to the complete graph, it leaves room for what is still to come.

Lines need no filter of their own here. A line disappears together with either of its ends. If a line should appear later than both of its nodes, add a second filter of the kind `edge-filter`.

Going backwards works the same way, so a slider is one more line of code:

```ts
slider.addEventListener('input', () => replay.show(Number(slider.value)))
```

## Shorten the waiting

Real runs mostly wait. If you play a run of an hour at sixty times its speed, everything interesting happens in a few bursts, with nothing in between. If you give each step the same time instead, the difference between a quick step and a slow one is gone.

A middle way is to keep the order and shorten each gap, with a lower and an upper limit:

```ts
const pause = (gap: number) => Math.min(1500, 130 + gap * 0.25)
```

Both values are in milliseconds. A pause of two seconds becomes about 0.6 seconds, a pause of five minutes 1.5 seconds. Show the real time next to the graph, otherwise people take the playback for the real pace.

## An example: watching a coding agent

The [agent replay](/react/agent-replay/index.html) uses both ideas. It turns the log of a coding agent into a graph: each command, each file and each subagent appears when it happened. The run it opens with is staged on a small shop project. Its commands and results are real, while the texts and the pace were set by hand.

![The replay in the middle of the run. Two subagents read files above and below the main line, and the panel on the right lists the steps so far.](/blog/media/replay-a-growing-graph/middle.webp 'Halfway through: two subagents work at the same time, each in rows of its own.')

It also shows where the simple version reaches its limits:

- **A long run does not fit on the screen.** The camera has to follow the current step then. Move it gently, and stop following as soon as the reader pans or zooms.
- **Some people don't want motion.** With reduced motion switched on in the system, the example opens with the finished graph.
- **A canvas needs a second way in.** A list beside the graph holds the same steps for keyboards and screen readers.

## When this does not work

You need to know the end. For a graph that grows live, nobody can reserve the right places, and [placing only the new nodes](/blog/adding-nodes-without-moving-the-graph/index.html) is the better answer. If nodes also disappear over time, the [time filter guide](/docs/guides/temporal-filter.html) shows filters with a start and an end.

There is a price as well. Early steps look oddly spread out, because the room is kept for later ones. In the demo you can see that at step 5. We think that is a fair trade for a picture that holds still.

GraphSpotlight is a public alpha, so its API can change. The source of the replay is [on GitHub](https://github.com/kwitosse/graphspotlight/tree/main/examples/react/agent-replay).

_Drafted with AI assistance. The code samples and numbers were run before publishing._
