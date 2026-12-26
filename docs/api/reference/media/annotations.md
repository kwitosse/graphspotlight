---
title: Annotate Nodes and Edges in a Graph
description: Attach notes to a node, an edge or a fixed position without changing the graph, its layout or the selection.
---

# Graph annotations

Annotations attach your own notes to a node, an edge or a fixed world position. They do not create graph items or change labels, layout, selection or camera.

The notes are independent and application-owned; they follow their source node, source edge or world coordinate. The
[image export example](../../vanilla/image-export/index.html)
has an opt-in annotation editor and separate saved-view/notes document.

```ts
import { attachGraphAnnotationEditor } from '@graphspotlight/interactions'
import {
  createGraphAnnotations,
  createGraphAnnotationLayer
} from '@graphspotlight/renderer'

const notes = createGraphAnnotations({
  version: 1,
  annotations: [
    {
      id: 'investigation',
      text: 'Verify this dependency',
      anchor: { type: 'node', id: 'api' },
      screenOffset: { x: 0, y: -60 }
    }
  ]
})
const measure = document.createElement('canvas').getContext('2d')!
const layer = createGraphAnnotationLayer({
  id: 'notes',
  registry: notes,
  sourceContext: () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  }),
  measureText(text, style) {
    measure.font = `normal ${style.fontSize}px ${style.fontFamily}`
    measure.direction = style.direction ?? 'ltr'
    return measure.measureText(text)
  }
})
const handle = renderer.addLayer(layer)
const detachEditor = attachGraphAnnotationEditor(editorContainer, notes)
await document.fonts.ready
layer.invalidateMeasurements()
```

Registry helpers come from renderer; the optional DOM editor comes from
interactions. `replace`, `upsert` and `remove` publish complete immutable
revisions. Unknown fields, getters, custom prototypes, invalid/oversized text
and nonfinite coordinates reject before publication. Observer errors occur
after publication and carry `committedRevision`; they do not roll back notes.
Synchronous recursive publication from an observer rejects. All other observers
still receive the committed state. Dispose the editor/layer through their own
cleanup functions; the registry remains app-owned.

Annotation IDs are independent nonempty strings. Source owner IDs follow Core's
`String(id)` rule: numeric `1` and string `'1'` target the same owner; `''` is
valid. Missing, filtered and collapsed owners keep their full editable notes.
Original-source provenance is required: notes never project onto a synthetic
group/aggregate just because its visible ID matches. Nodes use their published
center; edges use their native routed/curved/loop anchor. For a custom visual
with different geometry, choose an explicit world point. Await/cancel transient
animations before relying on exact visual anchoring.

Default limits are 200 notes, 8192 UTF-16 units per text, 262144 total text units
and 2000000 input JSON units. Configurable hard ceilings are 2000/65536/1048576/
8000000 respectively. JSON length rejects before parsing; object configurations
also reserve worst-case escaping/structural capacity. Annotation world points
are limited to absolute 100000000 units and CSS offsets to 10000px. These are
annotation safety limits; the graph keeps its own coordinate model. Unusable
owner geometry receives an explicit `invalid-geometry` status. Source/view
indexing and native path preparation still scale with graph and route size.

Text wrapping uses the shared Canvas/SVG measured layout. Defaults are 14px
sans-serif text, 240px width, eight lines and 8px padding. Style overrides bound
font size to 8..96px, width 32..1024px, lines 1..32 and padding 0..32px. Colors
accept hex values, black or white; direction is LTR/RTL. Full text remains in the
registry/editor when display lines ellipsize. Notes are pass-through overlays;
their boxes do not participate in graph label collisions or graph picking.

The editor lists complete text and keeps one active native textarea draft.
Save, Cancel, Reload and Delete work without Canvas input. Unrelated updates
preserve the draft and focus. A concurrent change/reanchor/deletion marks the
draft stale and disables Save until explicit Reload/Cancel; a stale draft never
silently overwrites a newer note. Plain text uses value/textContent throughout.

`notes.capture()` returns a version-1 annotation document; `parseGraphAnnotations`
validates JSON or unknown data. Graph JSON and SavedView v1 do not include notes.
Normal view restore leaves the registry intact, so notes follow restored
positions/camera. To restore a particular note revision alongside a view, store
an app envelope, parse both documents first, restore the view, then replace
notes. Those controllers do not form an atomic transaction: existing structured
SavedView failures still apply. No browser storage or network writes are hidden.

The annotation Canvas layer participates in PNG and its safe vector hook in SVG.
The DOM editor is excluded. Existing `layers` options control inclusion. Selection
exports include source notes only when their owner appears in the export
snapshot. World notes have no implicit selected-owner membership and remain
eligible within the crop. Notes never enlarge graph/selection crops; outlying
boxes may clip, as reported by existing unbounded-layer metadata. JSON is the
lossless export of all notes and full text. Visual export's `empty` flag still
describes graph items.
