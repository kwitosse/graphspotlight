---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Every `Graph` now describes itself to screen readers in a few sentences: numbers, groups, the most connected nodes, the direction and the longest chain. The text follows filters and groups. The new `description` option changes or removes it, and `GraphDescription` shows it to everyone. Without a framework, use `attachGraphDescription`.
