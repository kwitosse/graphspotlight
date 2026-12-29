---
'@graphspotlight/analytics': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphAnalysis` lets people ask questions about the graph, such as which nodes connect the others, which must not fail and which belong together. The answer colors and sizes the graph. One sentence explains it, says whether it is exact, and a list leads to the first ten. It counts only what filters leave visible, keeps the page responsive and can be stopped. `GraphStylePicker`, `GraphTable` and `GraphHistory` know the answer too. Eight questions, such as `createConnectorsQuestion`, are in `@graphspotlight/analytics`, and any function can be one. Without a framework, use `attachGraphAnalysis`.
