---
'@graphspotlight/interactions': minor
'@graphspotlight/react': minor
---

The keyboard reaches connected nodes directly. In a focused graph, Alt with Up or
Down steps through the connections of a node, and Alt with Right or Left goes along
an edge to the node at the other end. Letters jump to a node by its name, and Shift
with Space selects a range. A focused node now says how many connections it has.
Translate these texts with the new `connectionDescription` of `itemList`.

If your app uses single letters as shortcuts while the graph has the focus, call
`preventDefault()` in your handler, and the list ignores them.
