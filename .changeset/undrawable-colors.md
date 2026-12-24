---
'@graphspotlight/renderer': patch
'@graphspotlight/renderer-webgl': patch
---

A color that cannot be drawn, such as a typo or `var(--brand)`, is now named once
in the console. Before, such nodes were invisible on Canvas and black with WebGL,
without a hint. CSS variables have to be resolved before they reach a style.
