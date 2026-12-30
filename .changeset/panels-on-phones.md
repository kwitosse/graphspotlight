---
'@graphspotlight/engine': minor
'@graphspotlight/layer-minimap': minor
'@graphspotlight/react': patch
'@graphspotlight/vue': patch
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

Panels leave more of the graph free on phones. A minimap without a size of its own takes at most about a third of the width of the graph. The legend and the style picker start as a button when they would cover more than about a seventh of a graph below 480 pixels, and a tap opens them. With `compact`, the minimap plugin is 180 by 120 pixels by default, like the minimap components.
