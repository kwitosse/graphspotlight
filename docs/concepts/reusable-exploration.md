# Reusable exploration and a semantic companion

Search, focus and selection belong to the shared interactions package, so vanilla
and React applications use the same behavior. Try the
[accessible exploration example](/vanilla/exploration/).

`searchGraph(snapshot, query, options)` is pure: it searches source IDs, labels
and edge endpoints using all whitespace-separated terms, case-insensitively.
`nodeText` and `edgeText` include domain fields; `nodeFilter` and `edgeFilter`
limit matches. Pass a current snapshot each time. Neither search nor these
predicates mutate source data or install graph-view filters.

```ts
import {
  createGraphExploration,
  attachGraphCompanion
} from '@graphora/interactions'

const exploration = createGraphExploration(engine, {
  subscribe(refresh) {
    const stopSource = engine.onAny(refresh)
    const stopRuntime = engine.onAnyLifecycle((event) => {
      if (
        event.type === 'render:after' ||
        event.type === 'view:changed' ||
        event.type === 'view:error'
      )
        refresh()
    })
    return () => {
      stopSource()
      stopRuntime()
    }
  }
})
const detach = attachGraphCompanion(companionElement, exploration)
// Before removing the component or destroying the engine:
detach()
exploration.destroy()
```

Alternatively render `exploration.getState()` with your own HTML or framework.
Subscribe to receive changed states, and call `setQuery`, `focus` and `select`
from application controls. React can subscribe with an effect and dispose that
subscription on unmount. The controller reads public snapshots and writes only
interaction state; it has no dependency on the engine or React package.

Hidden source matches remain listed and explain that filters or grouping hide
them. Activation is disabled for those items and while a filter error leaves the
view stale. Clearing a graph filter makes existing source matches available
again. Search text does not change the graph filter or move graph focus.
Custom predicates can close over application state; call `refresh()` after that
state changes.

Focusing an item does not select it. Selection checkboxes do not move logical
focus. Hidden selection is retained, deleted selection is removed. Focus hidden
or removed by view changes moves to the nearest remaining visible item
in source node-then-edge order, followed by synthetic items. Empty views clear focus. Canvas/programmatic state
updates are reflected without moving DOM focus away from application controls.

The DOM companion uses native lists, buttons and checkboxes with a labeled search
input and polite status announcements. DOM rows retain their elements when state
changes. If a focused row disappears, focus returns to the companion search
field. It installs no global keyboard shortcuts and does not intercept typing.
Applications own layout and styles; use `.graphora-companion`,
`[data-graphora-item]` and `[data-focused="true"]` for presentation.

The controller lists original source items. Synthetic group IDs are not
individually selectable through this source-item companion; grouped-away source
items are explained as hidden. A grouped summary view can be added by the
application using its provenance model.

Existing visible synthetic focus and selections are preserved by the controller;
they are not erased just because search only lists source items. Last known
synthetic identities are retained while the view is stale. Application observers
must settle: synchronous reentrant updates are coalesced into at most sixteen
passes before an explicit non-settling error is thrown. A caller can remove the
offending observer and refresh again.

Chromium tests establish DOM semantics, input focus and actual Canvas/list
synchronization. Actual screen-reader and physical assistive-technology testing
is still required before claiming a fully accessible graph experience. The
Canvas itself does not gain semantic item DOM from this helper.
