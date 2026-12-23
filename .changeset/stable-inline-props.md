---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
---

Zoom, selection and moved nodes now stay when `layout`, `theme` or
`interactionStyles` change in React and Vue. Writing
`layout={createForceLayout()}` or `theme={{ ... }}` inline no longer resets the
graph on every render. A built-in layout runs again only when its options change.
Memoize layouts that take functions.

`onReady` now fires again only when `rendererFactory` changes. A new theme no
longer reruns the layout. Call `runLayout()` if a theme changes node sizes and you
need new spacing.

`GraphEngine` has `setTheme` and `setLayout`. Custom layouts can set
`configurationKey` to be compared by their options.
