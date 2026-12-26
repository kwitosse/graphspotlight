---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Select a time range in the timeline. With `selectSpan`, `GraphTimeline` has two
handles for start and end, for mouse, touch and keyboard, and shows what exists or
happens in between. Dragging between the handles moves the range, and play moves it
through time. `defaultSpan`, `onSpanChange`, `getSpan()` and `setSpan()` control it.
`compareSelection` adds bars that show when the selected nodes and edges were
active. `nodeTime` and `edgeTime` can also return a list of moments, such as all
payments between two accounts.
