# Enter a nested group as its own view

Use the [Vanilla example](/vanilla/group-scope/index.html) or the
[React example](/react/group-scope/index.html) to open a team or subsystem,
inspect only its services, and return through a visible group path. Both pages
use the same controller from `examples/shared/group-scope.ts`; React only
renders its state.

This is an application recipe over public Engine contracts, not a new Engine
API. Copy the controller into your application and adapt the text.

## How it works

```ts
import { createGroupScopeController } from './group-scope.js'

const scope = createGroupScopeController(engine, {
  groups, // the same forest passed to engine.setViewGroups
  savedView: { codecs: appFilterCodecs, filterCodecIds } // as for saved views
})
scope.subscribe((state) => renderBreadcrumb(state.path))
scope.enter('payments') // save current context, then scope the view
scope.back() // restore the saved context
scope.goTo('platform') // breadcrumb: an ancestor, or null for the overview
```

- **Scope = one extra node filter.** `enter` appends a filter that keeps the
  members of the group and all nested sub-groups. It is evaluated after the
  application's own filters, so the result is the explicit intersection of
  both. A member hidden by an application filter stays hidden; the scope never
  reveals data.
- **Context = a saved view.** Before entering, the controller captures a
  `SavedView` (camera, filters, collapse state, synthetic positions, selection
  and focus). Back restores it with `restoreSavedView`. Breadcrumb jumps restore
  the matching saved context when one exists, otherwise they open the ancestor
  freshly.
- **Inside the scope** the entered group and its ancestors are expanded;
  collapse choices for sub-groups stay as they were. The camera fits the visible
  members. No layout runs: source positions and group membership are never
  written.
- **Boundary relationships.** `state.boundaryEdges` lists original edges with
  exactly one endpoint inside the scope, with their original ID, source, target
  and direction. Only edges that the application's filters already show in the
  overview are listed, using the same sequential filter evaluation as the view
  runtime. `state.insideEdgeIds` lists the visible edges inside.
- **Application filters while scoped.** Use `scope.setUserFilters(filters)`, or
  `engine.updateViewFilter` / `engine.setViewFilterEnabled` on your own filter
  IDs. A plain `engine.setViewFilters` call would drop the scope filter.

## Results that need a clear answer

| Situation                         | `state.status`   | What the user sees                                                  |
| --------------------------------- | ---------------- | ------------------------------------------------------------------- |
| Group has members                 | `scoped`         | Members, inside edges, boundary list                                |
| Group has no members at all       | `empty-group`    | Empty canvas, "… contains no nodes", path and Back still work       |
| All members hidden by app filters | `filtered-empty` | "… the active filters hide all of them", no boundary edges revealed |
| Group removed by `setGroups`      | nearest ancestor | Notice naming the removed group                                     |
| Saved context names removed IDs   | restored context | Notice listing missing groups, nodes or edges                       |

`scope.capture()` returns JSON with the current view and the Back contexts.
`scope.restore(json)` reconciles each saved context against current groups and
data before restoring it: saved group definitions are replaced by the current
ones, a scope on a group that no longer exists falls back to the overview with
the saved filters, and `restoreSavedView` reports missing node and edge IDs.

## Input and accessibility

- Pointer: double-click a collapsed group node.
- Keyboard: focus the graph, ArrowRight/ArrowLeft move focus between visible
  nodes, Enter opens a focused group, Escape or Backspace goes back.
- The group path is a `nav` with `aria-current="location"` on the current
  level. A text panel lists sub-groups as buttons, the visible services and the
  boundary relationships, so the whole flow works without the Canvas.

## Decision record for GAP-I15

Investigation task: "Which services in Payments depend on something outside
the Platform, and who calls into Payments?" with two group levels
(Company › Platform › Payments).

| Approach                         | Steps for the task                                                                                                                                   | Gaps                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Collapse + search + list (today) | Expand Company and Platform, collapse siblings, search for each Payments service, read neighbours from the list, then re-collapse by hand to go back | Other groups remain on canvas; crossing edges are not separated; no way back to the earlier camera/focus except bookmarks |
| Group scope recipe               | Open Platform, open Payments, read the boundary list; Back twice                                                                                     | Group positions are the overview's; no local layout inside the scope                                                      |

Effort: about 700 lines of shared example code (controller, input helper),
two thin pages and 9 unit tests. No Engine change was needed.

- **Go** for the recipe as documented here.
- **Defer** an Engine contract. The recipe found no gap that public APIs could
  not cover. Revisit if applications need a scope that also shows outside
  endpoints as ghost nodes, or a local layout inside the scope combined with
  [local group layouts](./local-groups.md).

Related: [nested groups](../concepts/nested-groups.md),
[saved views](../concepts/saved-views.md).

## Move one service between existing groups

Open <a href="../../storybook/?path=/story/group-membership-edit--move-one-service" target="_self">Move one service between groups</a>.
The native nested list exposes every service and its group. Open **Move Ledger
worker**, choose Billing or Reporting and apply the move. Audit is read-only.
**Cancel move** or Escape in the form drops the draft. Apply, cancel, undo and
redo return focus to the original service's button in its current group. The
status text explains the result, and the graph caption identifies the original
relationship and current membership.

The fixture stores a group ID on the original service record. On confirmation,
the host checks that the record still matches the opened draft and validates the
destination against its directory and permissions. It makes one
`createEditHistory().apply()` call to update that record. It rebuilds the view
groups with `engine.setViewGroups()` after apply, undo or redo, using the same
group projection as the scope examples above. The service ID,
coordinates and incident edge stay stable. Missing, current and read-only
targets leave both the source graph and history intact.

To copy it, take the recipe and its adjacent styles from the story. Mount it into
an element with `mountGroupMembershipEdit(element)` and call its returned
cleanup on unmount. Use matching installed versions of `@graphspotlight/core`,
`@graphspotlight/editing`, `@graphspotlight/engine` and `@graphspotlight/renderer`.

## Choosing group editing controls

The host owns the group directory, permissions, persistence, cross-client conflicts
and the focus destination if a service disappears. The single-service example
above needs only the existing grouping and edit-history APIs. Use the following
decisions when extending it.

- **Context toolbar.** A host can open native action buttons from the visible
  focus or an `onContextMenu` request. The event identifies a node, edge or
  canvas target. The host knows which commands that target permits and where to
  return focus on Escape. Revisit a shared anchor helper if hosts repeatedly lose
  the toolbar target after pan or zoom, or keyboard invocation opens it on a
  different item. See [context menus](../concepts/interactions.md#context-menus).
- **Structured group list.** Use nested lists and named buttons for browsing.
  The scope path above supplies Back and the current group. Inline label editing
  (#186) and loading children on demand (#187) have their own examples. Revisit
  a tree-navigation helper if lazy expansion or virtualized rows repeatedly lose
  the focused source ID and the host cannot restore it with the group path.
  See [input and accessibility](#input-and-accessibility).
- **Membership changes.** One service can move between two existing writable
  groups with one source edit and one Undo. The view groups are rebuilt after
  that edit. A synchronous source-change observer can still see the previous
  grouping until the rebuild finishes. Moving several selected nodes into a
  nested group belongs to #188. Revisit that workflow when a host needs one
  preview, permission checks for every member, and a single Undo for the set.
  In linked views (#197), the host still validates the destination of each move.
  See [the single-service recipe](#move-one-service-between-existing-groups).
- **Drop targets.** The destination list already gives pointer and keyboard
  users an explicit, validated choice. For a drag-based host, use its group
  rows as candidate targets and run the same destination checks on release.
  The existing palette drops a new node onto the canvas. Moving an existing
  member needs the group's ID and permission as well. Revisit a canvas target
  helper if overlapping nested groups give different answers for the preview
  and drop on the same point. See [palette and editing tools](./editing.md#resize-bend-points-labels-and-palette).
- **Context-sensitive cursors.** Use the renderer's public `pick(point)`, the
  active tool and the host's permission check to choose a CSS cursor. Keep the
  same destination name and availability in the form for keyboard and touch
  users. Revisit a shared hit-resolution helper if the cursor offers a move
  where the active tool consistently rejects the same hit, for example at a
  node handle over a group. See [app-owned pointer input](../concepts/interactions.md#app-owned-listener-flow).
- **Draw a rectangle to create a node.** Palette insertion and resizing an
  existing source-sized rectangle are available today. If creating the node at
  its final size matters, first try a host tool that previews the two corners
  in world coordinates, discards them on Escape, and confirms a single
  `add-node` history operation with center and positive dimensions. Revisit
  a shared gesture helper if hosts reproduce a conflict with pan or region
  selection, or need an intermediate source edit to get a valid preview.
  See [source sizes and resize handles](./editing.md#resize-bend-points-labels-and-palette).

Alignment (#208), insertion into an edge (#209) and port placement (#210)
operate on geometry or connections. For a selection-wide resize (#211), the
next case is multiple minimum sizes around one fixed anchor with one Undo. For
subgraph placement (#212), it is a cancellable preview with remapped IDs and
internal edges committed together. Each can be evaluated independently of
membership editing. See [alignment](./editing.md#align-and-distribute-selected-nodes)
and [clipboard and snapping](./editing.md#clipboard-and-snapping).
