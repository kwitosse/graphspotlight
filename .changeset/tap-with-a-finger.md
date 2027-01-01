---
'@graphspotlight/interactions': minor
'@graphspotlight/engine': patch
'@graphspotlight/editing': patch
---

Tapping with a finger hits what people mean. A tap or a long press up to about
20 pixels beside a small node selects that node, and an edge needs less aim too.
A finger may also move 8 pixels instead of 4 before a tap becomes a drag: touch
now uses twice the `dragThresholdPx`. A mouse works as before, and a drag still
moves a node only when the finger starts on it.

On iPhones, the lists in `GraphNotes` and the field that renames an item no
longer make the browser zoom into the page.
