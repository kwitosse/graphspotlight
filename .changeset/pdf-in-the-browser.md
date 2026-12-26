---
'@graphspotlight/renderer': minor
---

Add `exportGraphPdf()` in `@graphspotlight/renderer/pdf`. It makes a PDF with
vector lines and real text in the browser, without a server. It takes a renderer
or the graph handle of React, Vue, Svelte or Angular. Pass TTF, OTF or WOFF files
to embed fonts. Text that no font can write, such as Arabic, becomes a picture
with searchable text, and the result lists it. Apps that do not import the entry
point do not load it.
