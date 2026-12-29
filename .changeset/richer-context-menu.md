---
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
'@graphspotlight/svelte': minor
'@graphspotlight/angular': minor
---

The menu of `GraphContextMenu` can do more. Entries can have an icon, a description, a check mark, a warning color and a shortcut, which also works while the menu is closed and the graph has the focus. An entry with `items` opens a submenu, and entries can load when the menu or a submenu opens. Your own content, such as a row of colors, goes above the entries. A ref opens the menu from a button, and `onOpenChange` reports it. The menu closes when its node or edge is gone.

**TypeScript:** `items` of `attachGraphContextMenu` is now optional, and it can return a promise.
