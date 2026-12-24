---
'@graphspotlight/renderer': patch
---

SVG export accepts every plain CSS color that Canvas draws, such as `oklch()`,
`lab()`, `color()`, `color-mix()` and `hsl(120deg …)`. Before, one such color in
a theme or style made the whole export fail.
