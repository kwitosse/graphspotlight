---
'@graphspotlight/layer-density': patch
---

Exporting an image no longer changes the density overview on screen. Before,
`cellAt()` looked up cells with the camera of the export until the next frame, and
`onChange` could report that the overview had turned off.
