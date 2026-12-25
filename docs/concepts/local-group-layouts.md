# Open groups and resize cards locally

Install `createLocalGroupLayoutController` explicitly to keep the outer graph
stable while opening groups or repairing measured card growth. Engine and React
continue to use manual layout by default.

```ts
import { createLocalGroupLayoutController } from '@graphspotlight/engine'
import { createHtmlNodeLayer } from '@graphspotlight/renderer'

engine.setViewGroups({
  groups: [{ id: 'services', nodeIds: ['orders', 'payments'] }],
  collapsedGroupIds: ['services']
})
const groups = createLocalGroupLayoutController(engine, {
  groups: [
    {
      groupId: 'services',
      bounds: { minX: -400, minY: -300, maxX: 400, maxY: 300 },
      releaseNodeIds: ['worker']
    }
  ],
  reopen: 'preserve-known',
  fixedNodeIds: ['api'],
  controlledNodeIds: ['database'],
  requireMeasurements: true,
  insertion: { maxLocalDisplacement: 120 }
})

renderer.addLayer(
  createHtmlNodeLayer({
    measurements: groups.measurements,
    mountCard(element, context) {
      element.textContent = context.node.label ?? String(context.node.id)
    }
  })
)

const opening = groups.open('services')
console.log(await opening.finished)
groups.close('services')
// On component/application teardown:
groups.dispose()
```

Configure actual membership through `engine.setViewGroups` first, as above. The controller
reads that public configuration on each request, including nested collapsed IDs.
Use the same `measurements` host with `createReactHtmlNodeLayer`; React renders
cards and uses the same engine workflow.

`preserve-known` means authoritative current source or synthetic positions remain
exact. Hidden source coordinates already live in the Engine store; synthetic
coordinates already live in the view. No second position cache replays old values
over application changes. Opening alone changes visibility. An explicit opening
job may place unknown visible members near the former synthetic group anchor,
then the known source centroid or region center. Reopening known members is a
no-op for layout and does not fit the camera. Selection remains owned by Engine.

These are **bounded world-space group regions**. Current grouping exposes
membership, visible representatives and decorative backgrounds. It has no public
compound transform, interior coordinate system, group collision body or compound
ports. Nested groups therefore share world coordinates. Each policy can specify
a different region; overlapping nested regions constrain their shared visible
members by intersection. A global outer layout remains a separate explicit
application action. External edges remain present for placement; this helper does
not route compound ports or reroute edge artifacts.

The HTML measurement host forwards existing ownership and source/view guards.
Initial dimensions permit placement of unknown members; they do not release known
members. Changed dimensions from card content, font or image loading coalesce in a
16 ms queue. Equal reports and layout position commits enqueue nothing. The helper
does not subscribe to render/position events, preventing layout feedback. Direct
measurement users may call `repair('services', ['api'])` after publishing a changed
body to Engine. The changed card stays anchored; only explicit `releaseNodeIds`
within the requested visible group can move. Hard fixed/controlled IDs always win.

`requireMeasurements: true` waits for measurements of every visible body, including
protected obstacles. This is useful for cards and reports a `missing-measurement`
conflict after `measurementTimeoutMs` (default 1000, maximum 30000). Ensure visible
offscreen/virtualized obstacles have retained measurements or provide them through
the public Engine measurement API. Without that flag, Engine's normal body style
geometry is available as a fallback. The scoped job captures immutable current
world geometry before asynchronous work.

Local insertion supplies measured rectangle separation, region constraints,
bounded work and atomic publication. Too little room, too large a card, an
unpositioned protected node, or exhausted capacity produces an explained
`conflict`/`limited` state without partial positions. Unrelated existing overlaps
are outside this local repair guarantee. Visual source coordinates change only
on a successful explicit scoped job; source membership, attributes and domain
coordinates never change. Synthetic coordinates remain view-owned.

Observe `getState()`/`subscribe` or await a job's `finished`. `cancel()` cancels
that batch only; cancelling one coalesced request cancels the coalesced batch.
Close, a newer active request, or disposal cancels owned jobs. Source, filter/view,
geometry, drag/manual-position and Engine destruction guards reject late work.
New measurement dimensions supersede an active job and schedule a fresh batch; still-owned outstanding changed bodies and groups remain part of that batch, so an unresolved resized card cannot silently become a movable sibling or an ignored stationary overlap. Source/view/position changes drop stale scope.
the previous job reports cancellation. A queued job never applies to a newer
source/view or position owner. Disposal does not cancel another application's
layout algorithm.

See the runnable Vanilla and React `local-groups` examples for opening nested
members, hard pins, controlled external neighbors, card growth, oversized-card
conflicts, filtering/deletion and inspection of source/view identities and camera.
