---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
'@graphspotlight/spatial': patch
---

Mouse and trackpad do what people expect:

- Pinching on a trackpad zooms as far as the fingers move, about five times as far as before. This also holds for 3D graphs. If you set `pinchZoomSensitivity` to make up for it, remove it. One step zooms by a factor of at most 1.28, so Ctrl with a mouse wheel does not jump.
- When a layout, new data or the camera moves the graph under a resting mouse, hover, highlight and tooltip change to what is under the mouse now.
- The wheel scrolls a list inside an HTML card. The graph zooms again when the list is at its end and the wheel has paused.
- Pressing the right button while dragging opens no menu.
