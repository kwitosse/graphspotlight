---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

`GraphSavedViews` lets people save how the graph looks under a name and open it again. A view holds closed groups, filters, hidden items, the selection, the places of the nodes and the camera, and shows the same part of the graph on a screen of another size. Your app stores the views as plain JSON with `onViewsChange`, and `defaultViewId` opens one from a link. `GraphHistory` has the new part `view`: opening a view is one step. Without a framework, use `attachGraphSavedViews`.
