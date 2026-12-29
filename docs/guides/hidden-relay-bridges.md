# Trace a connection through hidden relays

Hide intermediate relay nodes and still show which services are connected
through them. Use this when you need a simpler view that can reveal the original
hops.

<a href="/storybook/?path=/story/hidden-relay-bridges--trace-original-transfers" target="_self">Open the print-room relay explorer</a>. Choose **Hide both relays**. The solid direct transfer from Intake to Print stays visible alongside a dashed, directed virtual link. Open **Virtual link desk → print** for the ordered node IDs and the original edge ID and endpoints of each hop.

**Reveal this path** restores West relay (numeric ID `7`) and its original transfers. East relay stays hidden. The same virtual link can now show the alternate path through East relay. **Show all originals** clears the filter and the limit. The store retains its original IDs, directions and parallel edges throughout.

This recipe names every node and edge that may take part, because it shows the
evidence. If you only want to hide nodes and keep the connections,
[`bridgeHiddenNodes()`](./shared-values.md#hide-nodes-and-connect-their-neighbors) is
enough.

## Reuse the recipe

Copy the Storybook example into a React TypeScript app as `hidden-relay-bridges.tsx`. It imports React and the public `@graphspotlight/core`, `@graphspotlight/engine` and `@graphspotlight/renderer` packages. Render `<RelayBridgeExplorer />`. The source and virtual connection lists provide the same evidence by keyboard as the graph does visually.

The host explicitly supplies the visible terminals, eligible hidden intermediates and allowed directed source-edge IDs. It applies the node filter and projection together with `setViewConfiguration`. For every `kind: 'projection'` entry it resolves `witness.nodeKeys` and `witness.edgeKeys` against the source store. The ordered original IDs identify the evidence even when there is a parallel edge or another path with the same length. The virtual ID identifies the ordered terminal pair within the projection and can keep the same value when the witness changes.

## Direction and search limits

- A bridge needs at least one hidden intermediate. Traversal follows source arrows and stops at visible nodes. The undirected Bind–Shelf link stays visible as an original and is excluded from the directed evidence allowlist. There is no inferred bridge to Shelf or in the reverse direction.
- The SDK retains one shortest eligible witness per ordered pair, with ties broken by source edge keys. A relay cycle terminates through the visited-node check. The witness establishes one route. It does not establish uniqueness or prove that an intermediate is unavoidable.
- This fixture admits up to three hops, eight outgoing arcs per node, 64 visits, four output edges and 24 witness items. **Limit to one virtual link** deliberately makes the result partial. Missing pairs in a partial result are unresolved.
- The projection has its own evidence allowlist. When adapting the recipe, populate it from the links the viewer may inspect. A display-only edge filter does not remove an ID already present in that allowlist.

See [the SDK projection contract](../concepts/reusable-exploration.md) for configuration, failure handling and saved views.
