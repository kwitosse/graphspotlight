---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphChanges` shows what changed between two versions of a graph. Pass the earlier one as `before`. New, removed and changed nodes and edges get a color and a sign, and removed ones appear pale at their old place, without entering your data. A list goes from change to change and names the old and the new values. A switch shows the version before, after or both, with every node in the same place, and everything unchanged can fade or be hidden. The code loads with the first comparison. Without a framework, use `attachGraphChanges`. The history of a graph has a new part `changes`.
