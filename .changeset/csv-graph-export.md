---
'@graphspotlight/adapter-csv': minor
---

Add `serializeCsvGraph` to export a chosen graph as separate node and edge CSV tables with mappings for reimport. The default export preserves graph keys and edge direction. Opt in to `spreadsheetSafe` to prefix formula-like cells and reject collisions between protected IDs. The API works in Node.js and browsers.
