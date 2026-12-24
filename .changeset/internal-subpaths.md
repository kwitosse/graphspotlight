---
'@graphspotlight/engine': minor
'@graphspotlight/interactions': minor
'@graphspotlight/renderer': minor
---

**Breaking later:** helpers that only the GraphSpotlight packages use moved to
`@graphspotlight/engine/internal`, `@graphspotlight/interactions/internal` and
`@graphspotlight/renderer/internal`. The old imports still work in this release
and are marked `@deprecated`. The `/internal` entry points can change in any
release.
