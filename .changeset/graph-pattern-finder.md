---
'@graphspotlight/analytics': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphPatternFinder` finds all places with the same structure as the selected nodes. People choose which fields must be equal and go through the places. They can also search for triangles, stars, rings and chains, or a shape of your own. It counts only what filters leave visible, keeps the page responsive and loads when it first opens. `findPattern` and `findPatternInSlices` in `@graphspotlight/analytics` search for any small graph with conditions, and say whether the answer is complete. Without a framework, use `attachGraphPatternFinder`. The history of a graph has a new part `pattern`.
