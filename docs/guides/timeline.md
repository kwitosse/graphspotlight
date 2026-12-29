---
title: Show How a Graph Changed Over Time
description: Add a time slider with a play button or an event timeline to a graph in React, Vue, Svelte, Angular or plain JavaScript.
---

# Show how a graph changed over time

`GraphTimeline` adds a slider with a play button. The graph shows what existed at
the chosen moment. Nodes keep their places while others come and go.

To see every single event with its time, put an
[event timeline](#see-every-event-next-to-the-graph) next to the graph.

See it with real data in the
[npm time machine](../../react/npm-time-machine/index.html), or
<a href="../../storybook/?path=/story/react-building-blocks--timeline" target="_self">try
the small example in Storybook</a>.

## Add it

Put `GraphTimeline` inside `Graph` and say when each node exists:

```tsx
import { Graph, GraphTimeline } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'site', label: 'Website', data: { year: 2019 } },
    { id: 'search', label: 'Search', data: { year: 2021 } },
    { id: 'chat', label: 'Chat', data: { year: 2024 } }
  ],
  edges: [
    { id: 'site-search', source: 'site', target: 'search' },
    { id: 'site-chat', source: 'site', target: 'chat' }
  ]
}

export function ServiceHistory() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphTimeline<{ year: number }> nodeTime={(node) => node.data?.year} />
    </Graph>
  )
}
```

The type in angle brackets describes your `data`. The graph holds the items of all
times. Do not filter it yourself.

In [Vue](../concepts/vue.md#zoom-buttons-minimap-groups-and-trees) and
[Svelte](../concepts/svelte-angular.md#zoom-buttons-minimap-groups-and-trees) the
component has the same name. In Angular it is `graphspotlight-timeline`.

## Say when items exist

`nodeTime` and `edgeTime` return one of these:

| Value                                        | The item exists                      |
| -------------------------------------------- | ------------------------------------ |
| `2019` or `new Date('2019-03-01')`           | From this moment on                  |
| `{ from: 2019, to: 2023 }`                   | From 2019 until 2023 starts          |
| `{ to: 2023 }`                               | From the beginning until 2023 starts |
| `[{ from: 2012, to: 2015 }, { from: 2020 }]` | In several spans                     |
| `undefined`                                  | See below                            |

- A node without a time exists as long as one of its edges that has a time. So
  `edgeTime` alone is enough for a list of dated connections.
- An edge without a time exists as long as both of its nodes. An edge never shows
  without both.
- Parse text such as `'2019-03-01'` with `new Date(text)`.
- Numbers from 100,000,000,000 on count as milliseconds, like `Date.now()`.

## Select a time range

With `selectSpan`, the timeline has two handles and shows everything between two
moments:

```tsx
import { Graph, GraphTimeline } from '@graphspotlight/react'

export function Payments() {
  return (
    <Graph graph={graph} style={{ height: 400 }}>
      <GraphTimeline<unknown, { paidAt: Date }>
        edgeTime={(payment) => payment.data?.paidAt}
        selectSpan
        compareSelection
      />
    </Graph>
  )
}
```

<a href="../../storybook/?path=/story/react-building-blocks--timeline-span" target="_self">Try
it with phone calls in Storybook</a>, or open the
[fraud investigation](../../react/fraud-investigation/index.html).

- Drag a handle, or drag between the handles to move the whole range.
- A single moment such as `paidAt` is an **event** here. It shows only when it lies
  in the range. For something that stays, return a span such as `{ from: 2019 }`.
- For an edge with several events, return a list: `[monday, thursday]`.
- Both ends belong to the range. An item with `{ from, to }` shows when it exists at
  any moment of the range.
- An edge without a time shows together with both of its nodes, even if they exist
  at different moments of the range.
- Play moves the range through time. A range that covers everything starts empty
  and grows instead.

`compareSelection` adds bars for the selected nodes with their edges, and for
selected edges. Everything else turns gray, so people see when the selection was
active. It works without `selectSpan` too.

## Options

| Option             | What it does                                                                |
| ------------------ | --------------------------------------------------------------------------- |
| `range`            | First and last moment of the slider. Defaults to those in the data.         |
| `step`             | Size of one step, in milliseconds for dates. Whole numbers move by one.     |
| `defaultTime`      | Where the slider starts. Defaults to the end, or the start with `autoPlay`. |
| `selectSpan`       | Shows a time range with two handles instead of one moment.                  |
| `defaultSpan`      | Where the range starts and ends, such as `[2019, 2021]`.                    |
| `compareSelection` | Adds bars for the selected nodes and edges.                                 |
| `autoPlay`         | Plays once the graph is arranged.                                           |
| `playDurationMs`   | Time to play the whole range. Defaults to 15 seconds.                       |
| `formatTime`       | Text for a moment, such as `(year) => 'Season ' + year`.                    |
| `labels`           | Translates the names that screen readers announce.                          |
| `onTimeChange`     | Reports the shown moment. For dates, use `new Date(time)`.                  |
| `onSpanChange`     | Reports start and end with `selectSpan`, instead of `onTimeChange`.         |
| `onPlayingChange`  | Reports when playback starts and stops.                                     |

A ref has `play()`, `pause()`, `isPlaying()`, `getTime()` and `setTime()` for your
own buttons, and `getSpan()` and `setSpan()` for a time range. To place the timeline outside the graph, pass it the view from
`onReady` as `view`.

## See every event next to the graph

A slider answers what existed at a moment. `GraphEventTimeline` answers what happened
when, and in which order: payments, calls, messages or logins. It stands next to
`Graph` and gets its view:

```tsx
import { useState } from 'react'
import { Graph, GraphEventTimeline, type GraphRef } from '@graphspotlight/react'

interface Transfer {
  sentAt: string
}

const transfers = {
  nodes: [
    { id: 'mila', label: 'Mila' },
    { id: 'jonas', label: 'Jonas' },
    { id: 'shop', label: 'Shop' }
  ],
  edges: [
    {
      id: 't1',
      source: 'shop',
      target: 'mila',
      directed: true,
      data: { sentAt: '2026-03-14T10:02' }
    },
    {
      id: 't2',
      source: 'mila',
      target: 'jonas',
      directed: true,
      data: { sentAt: '2026-03-14T10:31' }
    }
  ]
}

export function Transfers() {
  const [view, setView] = useState<GraphRef<unknown, Transfer> | null>(null)
  return (
    <div
      style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', height: 480 }}
    >
      <Graph graph={transfers} onReady={setView} />
      <GraphEventTimeline view={view} />
    </div>
  )
}
```

Every node with an event has a row, and every edge with a time is a line between two
rows. The timeline finds the date in `data` itself. When there are several, or numbers
that are not dates, pass `edgeTime`. It returns the same values as
[above](#say-when-items-exist), and a span such as `{ from, to }` becomes a bar.

- Many events close together become one mark with a number. A double click opens it.
- The mouse wheel with <kbd>Ctrl</kbd> or <kbd>⌘</kbd>, two fingers and the buttons
  zoom, from years down to seconds. Drag to move through time, or use the handles at
  the bottom.
- Both views share colors, filters and the selection. Hover over a row or an event to
  bring it out in the graph.
- A double click on a name or a single event moves the graph there.
- People sort the rows, and pin the ones that they want to keep on top.
- Open groups of the graph are headings that people can close. `groupBy` groups the
  rows by something else.

| Option           | What it does                                                            |
| ---------------- | ----------------------------------------------------------------------- |
| `edgeTime`       | When an edge happens. Defaults to the date in its `data`.               |
| `groupBy`        | Text of the heading for a node, or `false` for no headings              |
| `defaultSort`    | `first` event, `last` event, `name` or most `events`                    |
| `defaultPinned`  | Ids of nodes whose rows start on top                                    |
| `defaultRange`   | The time in sight at the start, such as `[new Date('2026-03-01'), now]` |
| `fadeOutside`    | Fades everything in the graph that does not happen in the time in sight |
| `formatTime`     | Text for a moment                                                       |
| `labels`         | Translates the texts                                                    |
| `onRangeChange`  | Reports the time in sight. For dates, use `new Date(time)`.             |
| `onPinnedChange` | Reports the ids with a pinned row                                       |

Define functions outside of your component, because new ones read all events again. A
ref has `getRange()`, `setRange()` and `showAll()`.

With the keyboard, the arrow keys move between events and rows, <kbd>Space</kbd>
selects, <kbd>Enter</kbd> opens a mark with a number, <kbd>+</kbd> and <kbd>-</kbd>
zoom, and <kbd>0</kbd> shows everything.

It fills its parent, so give that a height. It stays smooth with 100,000 events.
<a href="../../storybook/?path=/story/react-building-blocks--event-timeline" target="_self">Try
it in Storybook</a>.

The code is in a package of its own, `@graphspotlight/event-timeline`, and an app
that does not use it does not load it. The framework packages bring it along. Without
a framework, install it and attach it to an empty element:

```ts
import { attachGraphEventTimeline } from '@graphspotlight/event-timeline'

const events = attachGraphEventTimeline(element, engine, {
  edgeTime: (edge) => edge.data?.since
})

events.showAll()
events() // Removes it.
```

## Without a framework

```ts
import { attachGraphTimeline } from '@graphspotlight/engine'

const timeline = attachGraphTimeline(element, engine, {
  edgeTime: (edge) => edge.data?.since
})

timeline.play()
// Later: remove the control and show the whole graph again.
timeline()
```

The timeline sets the inline style of `element`. Put margins on a wrapper.

## Save it as a video

`recordGraph` plays the timeline once and saves it as a video:

```ts
import { recordGraph, type GraphEngine } from '@graphspotlight/engine'

export async function saveHistory(engine: GraphEngine) {
  const video = await recordGraph(engine, { timeline: true }).finished
  video.save('history')
}
```

See [video export](../concepts/video-export.md) for formats and limits.

## Good to know

- The layout arranges the items of all times once, so nothing jumps later. A graph
  that starts small therefore leaves room for what comes.
- New data keeps the chosen moment. If the slider is at the end, it stays at the
  end and shows the new items.
- The arrow keys, Page Up, Page Down, Home and End move the slider. With a time
  range, each handle is a slider of its own.
- For people who prefer reduced motion, nothing fades and `autoPlay` stays off.
- A graph can have one timeline. Saved views do not store its moment. Save
  `getTime()` yourself and pass it as `defaultTime`, or `getSpan()` as
  `defaultSpan`.
- For exact UTC rules or lists of undated items, see
  [filter a graph by time](./temporal-filter.md).
- To find paths where each step comes after the one before it, see
  [paths in time order](./analytics.md#find-paths-in-time-order).
