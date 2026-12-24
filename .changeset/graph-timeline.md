---
'@graphspotlight/engine': minor
'@graphspotlight/renderer': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Show how a graph changed over time. `GraphTimeline` adds a slider with a play
button to a graph in React, Vue and Svelte, and `graphspotlight-timeline` does it
in Angular. Say when nodes or edges exist with `nodeTime` or `edgeTime`: a number,
a `Date`, or one or more spans. Nodes keep their places while others come and go,
and the change fades unless people prefer reduced motion. Without a framework,
use `attachGraphTimeline(element, engine, options)`. It works with every renderer.

`fitBounds` now centers the content in the free area when the padding differs per
side. It used to center it in the whole viewport.
