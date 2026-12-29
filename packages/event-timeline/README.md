# @graphspotlight/event-timeline

A timeline of events next to a graph. Every edge with a time is an event, and every
node with an event has a row. Colors, filters and the selection are the same in both
views.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

The React, Vue, Svelte and Angular packages bring it along as `GraphEventTimeline`.
Without a framework, attach it to an empty element whose parent has a height:

```ts
import { attachGraphEventTimeline } from '@graphspotlight/event-timeline'

const timeline = attachGraphEventTimeline(element, engine, {
  // Defaults to the date in `data`.
  edgeTime: (edge) => edge.data?.sentAt,
  onRangeChange: ([from, to]) => console.log(new Date(from), new Date(to))
})

timeline.setRange([new Date('2026-03-01'), new Date('2026-04-01')])
timeline.showAll()
timeline() // Removes it.
```

- Many events close together become one mark with a number. It opens with a double
  click, and when people zoom in, from years to seconds.
- An event is a moment or a span such as `{ from, to }`, and an edge can have several.
- People sort the rows, pin some to the top and close groups.
- Mouse, touch and keyboard work, and screen readers hear each event.
- Only the rows in sight are in the page. 100,000 events stay smooth.

See [the guide](../../docs/guides/timeline.md#see-every-event-next-to-the-graph) for
all options.
