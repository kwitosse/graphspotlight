---
'@graphspotlight/engine': minor
'@graphspotlight/interactions': patch
'@graphspotlight/react': minor
'@graphspotlight/renderer': minor
'@graphspotlight/renderer-webgl': patch
'@graphspotlight/vue': minor
---

The React, Vue and engine packages contain `GUIDE.md` with rules, starters and
copyable recipes for the installed version, so that coding assistants do not
have to guess the API. The website serves the same text as `llms-full.txt`.

- `exportImage({ scope: 'graph', scale: 'fit' })` makes a large graph smaller
  instead of failing at the size limit.
- A node with its own width and height keeps round corners when its shape is
  `rounded-rect`. Before, it was drawn with sharp corners.
- `@graphspotlight/react` exports the types that its props use, for example
  `GraphStyleRules`, `GraphViewFilter` and `RawGraph`.
