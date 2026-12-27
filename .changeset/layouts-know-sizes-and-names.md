---
'@graphspotlight/layouts': minor
'@graphspotlight/engine': minor
'@graphspotlight/react': minor
'@graphspotlight/vue': minor
---

Built-in layouts know node sizes without `measureNodes`, so cards no longer overlap. Positions can differ from the last version. Saved positions do not change. In the hierarchical, tree, radial, concentric and constrained DAG layouts, `rankSpacing`, `nodeSpacing`, `levelGap`, `nodeGap` and `ringGap` are now the free space between nodes. If your values include the node size, subtract it.

- The hierarchical layout keeps siblings in the order of your data, crosses fewer edges, makes room for edge labels and node names, and arranges unconnected parts in rows. `packComponents: false` puts them side by side as before.
- `edgeRouting: 'orthogonal'` draws the hierarchical layout with right angles.
- The tree layout leads edges around cards.
- Custom layouts can ask for sizes and room for labels with the capabilities `measuresNodes` and `labelRoom`.
