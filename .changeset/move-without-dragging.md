---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

Let people move nodes without dragging. `showMove` in `GraphControls` adds a button:
press it, then click the new place of the selected nodes. While the button has the
focus, arrow keys move them in small steps. In Angular, use `[showMove]="true"` on
`graphspotlight-controls`, and without a framework `showMove: true` in
`attachGraphControls`. The button is off by default. The slider of `GraphTimeline` is
now 24 pixels high, so it is easier to hit.
