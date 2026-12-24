---
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Svelte and Angular components now accept values that are typed with your own
records, such as `GraphStyleRules<Service>` or `GraphViewFilter<Service>[]`. In
Vue, a `GraphExpose` kept in a `ref` can be passed to `GraphControls`,
`GraphMinimap` and `useGraphSelector` without a cast.
