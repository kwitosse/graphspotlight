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
