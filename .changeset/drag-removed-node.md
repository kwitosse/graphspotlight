---
'@graphspotlight/interactions': patch
---

Removing a node, or replacing the graph, while a person drags that node now
ends the drag with a `cancelled` event. Before, the next pointer move threw
"Node id does not exist" from the event listener.
