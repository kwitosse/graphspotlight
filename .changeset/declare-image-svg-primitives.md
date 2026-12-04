---
'@graphspotlight/renderer': minor
---

Accept an explicit vector companion for managed images in SVG export. Canvas
and bitmap export keep using the managed asset and its existing fallback.
Companions accept reactive and readonly options, and match Canvas compositing
for the image background, artwork, and outline at partial node opacity.
