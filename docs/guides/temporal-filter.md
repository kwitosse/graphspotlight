---
title: Filter a Network Graph by Time
description: Show only the nodes and edges that exist at a chosen time or range and explore how a network changed.
---

# Filter a graph by time

Show only the items that exist at a chosen time or time range. Use this to
explore how a network changed.

[Open the live time filter and timeline example](/vanilla/temporal-infrastructure/).
A fictional town fibre network from 2018 to 2025: 13 sites, 17 links and 8
events. Scrub the timeline or type an exact UTC moment or range. Only the
visible membership changes; positions, camera and selection stay.

For a slider with a play button or a time range in one line, use
[`GraphTimeline`](./timeline.md). This page is for exact UTC rules, undated items
and saved views.

This is an application recipe, not a package API. Copy
`examples/shared/temporal-window.ts` and adapt the attribute names. It is built
from two public building blocks: [composable view
filters](../concepts/composable-views.md) and [saved
views](../concepts/saved-views.md).

## Time rules

| Rule                | Meaning                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Time zone           | Everything is UTC. `2024-03-15` is UTC midnight; `2020-02-01T00:00:00+01:00` becomes `2020-01-31T23:00Z`.    |
| Ambiguous times     | A date-time without `Z` or offset (`2021-05-01T08:00`) is rejected, never guessed. Numbers are rejected too. |
| Lifetime            | `[validFrom, validTo)`: start inclusive, end exclusive.                                                      |
| Open ends           | `validTo` missing or `null` means still in service. `validFrom: null` means since before records.            |
| Missing or invalid  | A missing `validFrom`, an impossible date or `validTo <= validFrom` makes the item undated.                  |
| Edges and endpoints | An edge is valid only while it **and** both endpoints are valid (intersection).                              |
| At a moment `t`     | Visible when `start <= t < end`.                                                                             |
| Range `[from, to)`  | Visible when the lifetime overlaps: `start < to && end > from`.                                              |
| Undated items       | Hidden by default, optionally shown, always counted and listed.                                              |

Half-open lifetimes make hand-overs exact. In the example Cabinet A1 ends and
Cabinet A2 starts at `2022-03-15T06:00:00Z`. One millisecond earlier only A1
is visible, at that instant only A2. They never overlap and never leave a gap.

## Install the filters

```ts
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createTemporalFilterCodec,
  createTemporalFilters,
  createTemporalIndexCache,
  evaluateTemporalMembership,
  type TemporalFilterState
} from './temporal-window.js'

const cache = createTemporalIndexCache()
const state = {
  query: { mode: 'instant', at: Date.UTC(2023, 7, 14, 13, 20) },
  undated: 'hide'
} as const

const engine = createGraphEngine({
  graph,
  renderer,
  viewFilters: createTemporalFilters(state, cache)
})

// Later, for a new time: one refresh, no layout, no camera change.
engine.setViewFilters(createTemporalFilters(nextState, cache))

// Counts and IDs for the same source and state, e.g. for a status line.
const membership = evaluateTemporalMembership(engine.snapshot(), nextState)
```

`createTemporalFilters` returns a node filter and an edge filter. The node
filter runs first; the engine then removes edges with a hidden endpoint, and
the edge filter hides edges whose own effective lifetime misses the query.
Dates are parsed once per source version through the shared cache.

## Scrub without extra work

Keep the slider as the only fast input and commit at most one state per
animation frame:

```ts
let pending: TemporalFilterState | null = null
let frame = 0
function schedule(state: TemporalFilterState) {
  pending = state
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    engine.setViewFilters(createTemporalFilters(pending!, cache))
  })
}
```

Frame the camera on the whole source, not on the visible subset, so moving
through time never moves the camera. Selected items that leave the window
stay selected and reappear when they are valid again.

## Save and restore the time

```ts
import { captureSavedView, restoreSavedView } from '@graphspotlight/engine'

const { codec, filterCodecIds } = createTemporalFilterCodec(cache)
const saved = captureSavedView(engine, { codecs: [codec], filterCodecIds })
restoreSavedView(engine, saved, { codecs: [codec], filterCodecIds })
```

The codec stores `{ version: 1, mode, at | from, to, undated }` with canonical
UTC strings. Decoding rejects unknown fields, zone-less times and empty ranges
before any restore phase, so a broken saved view leaves the current one as it
is.

## Boundaries

- The app owns data history. The recipe reads lifetimes from the current
  source attributes; the store version is not a time axis.
- Time-based layout is a separate follow-up. For playback, use
  [`GraphTimeline`](./timeline.md). Every control in the example works with the keyboard and nothing animates, so
  reduced motion needs no special path.
- The full contract is in `product/specs/temporal-filter-timeline.md`.

## Place events on a fixed UTC axis

<a href="../../storybook/?path=/story/utc-time-lanes--explore-dependencies" target="_self">Explore dependencies on a fixed UTC axis</a>
positions a synthetic two-day workflow. The optional host recipe uses a
regular graph with prepared positions and Engine view filters. The
lifetime filter above serves the separate task of showing what was active.

- The axis starts at `2026-04-14T00:00:00Z` and ends just before
  `2026-04-16T00:00:00Z`. Elapsed UTC hours are always multiplied by 36
  world units. The plot keeps its scale and width while filtering. Scroll
  horizontally with touch, the keyboard or the Earlier and Later buttons.
- The host declares the Intake, Processing and Release lanes in that
  order. Simultaneous events share the same X. Within a lane and instant,
  their original string IDs determine row order. Rows and lane heights are
  computed from the full fixture before filtering.
- The recipe accepts a real `YYYY-MM-DDTHH:mm:ssZ` or
  `YYYY-MM-DDTHH:mm:ss.sssZ`. The host can normalize offsets upstream.
  Missing times, other formats, impossible dates, unknown lanes and
  out-of-range events are listed as unplaced. A dependency to an unplaced
  event is listed with its original ID. Repeated IDs and unknown endpoints
  are input errors.
- A directed dependency that goes backward in time is flagged and stays
  selectable under its original ID. It keeps both endpoints and the
  timestamps they supplied. Simultaneous endpoints are allowed.
- Day filters are half-open and hide dependencies whose endpoints are
  filtered out. The position data and scroll offset stay fixed. Selection
  survives while the dependency is visible. The native dependency list
  also works with the keyboard.

To copy the example, take the recipe and adjacent CSS from the story. Install
matching versions of `@graphspotlight/core`, `@graphspotlight/engine` and
`@graphspotlight/renderer`. Call `mountUtcTimeLanes(element)` and run its
returned cleanup on unmount.

The recipe is bounded to a two-day event window, 64 events and 128
dependencies. It stacks exact simultaneous ties; close but distinct times can
still overlap visually. The event and dependency lists retain the corresponding
details. When visible dependencies have the same button text, each button also
shows its original edge ID. The two Check events occur one minute apart and
both feed Assemble. Their buttons identify `check-assemble` and `retry-assemble`.
The host owns timestamp normalization, lane definitions and
interpretation of chronology conflicts. Calendars, durations, editing and
dependency scheduling are separate workflows.
