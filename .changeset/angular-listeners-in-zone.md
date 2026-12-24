---
'@graphspotlight/angular': patch
---

In Angular apps with zone.js, a listener such as `(selectionChange)="selected =
$event"` now refreshes the template. Before, the view only changed when the
listener set a signal or something else triggered change detection.
