---
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

In Svelte and Angular, a graph with its own positions that is mounted in a
hidden tab is now framed when the tab is shown. Before, it stayed zoomed out so
far that nothing was visible. `fitToViewOnLayout` now applies to such graphs
too, and `false` leaves the camera alone.
