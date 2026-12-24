---
'@graphspotlight/svelte': patch
'@graphspotlight/angular': patch
---

In Svelte and Angular, a new `graph` that arrives during a drag now ends the
drag, as in React and Vue. Before, every further pointer move failed with "Node
id does not exist" when the new graph had no such node.
