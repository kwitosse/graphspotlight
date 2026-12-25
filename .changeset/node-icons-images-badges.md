---
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/export-browser': minor
---

Add the node styles `icon`, `iconColor`, `image`, `imageFit` and `badges`, and the label style `placement: 'inside'`. They work from data, themes and style rules, and in PNG and SVG exports.

A custom visual or badge that reaches past its node no longer blanks the graph. The WebGL renderer warns once when it is given `visuals`, which it does not draw.
