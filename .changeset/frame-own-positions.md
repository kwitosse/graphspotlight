---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
---

Graphs that bring their own positions no longer start off screen in React and
Vue. If no node would be visible, the component brings the graph into view once
when it is first shown. `fitToViewOnLayout` now also applies without a layout:
set it to always fit the first view, or to `false` to never do it. A `viewport`,
a `defaultViewport` or a camera you set yourself always wins, and a graph with
at least one visible node keeps its camera. In plain TypeScript, call the new
`frameInitialGraph(engine)` after mounting.
