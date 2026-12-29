---
'@graphspotlight/event-timeline': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphEventTimeline` shows when each edge happened, in a timeline next to the graph. Every node has a row, and an edge with a time is a line between two rows. Many events close together become one mark with a number, which opens when people zoom in, from years to seconds. Colors, filters and the selection are the same in both views. Rows can be sorted, grouped and pinned. It works with mouse, touch and keyboard, and stays smooth with 100,000 events. Without a framework, use `attachGraphEventTimeline` from the new package `@graphspotlight/event-timeline`.
