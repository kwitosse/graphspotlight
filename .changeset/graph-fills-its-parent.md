---
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/engine': minor
---

`<Graph>` in React and Vue fills a parent that has a height. Before, it was drawn 1 px tall without a style or class of its own.

- All bindings have `exportSvg` beside `exportImage`.
- `runLayout()` works without a `layout` prop, and groups switched on later are arranged.
- Expanding from a single start node works without a position for it.
- React entry points can be imported from server components.
