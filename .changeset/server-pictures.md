---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': patch
---

Make pictures of a graph on a server, without a browser. The new entry point `@graphspotlight/engine/server` has `renderGraphToSvg()`, which needs nothing else, and `renderGraphToImage()` for PNG, JPEG and WebP, which draws with the optional package `@napi-rs/canvas`. Both take the graph, layout, theme, style rules, groups and layers of the engine and use the same drawing code as the browser. Text is measured with your font file, with your own function or with built-in widths. The result lists what the picture could not show: HTML layers, images and missing characters.
