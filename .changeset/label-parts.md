---
'@graphspotlight/renderer': minor
'@graphspotlight/engine': minor
'@graphspotlight/renderer-webgl': patch
---

A label can mix several weights, colors and sizes: `label: { parts: createLabelParts([{ text: 'Emma', fontWeight: '700' }, { text: '\n12 left', color: 'green' }]) }`. Canvas, WebGL, PNG, SVG and PDF show the same picture. `labelPartAt()` finds the part under a click, for example for a link.
