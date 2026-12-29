---
title: Annotate Nodes and Edges in a Graph
description: Attach notes to a node, an edge or a fixed position without changing the graph, its layout or the selection.
---

# Graph annotations

Annotations attach your own notes to a node, an edge or a fixed world position. A note can also draw a box, an arrow, an area, a line or a distance. They do not create graph items or change labels, layout, selection or camera.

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
const layer = createGraphAnnotationLayer({
  id: 'notes',
  registry: notes,
  sourceContext: () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  })
})
const handle = renderer.addLayer(layer)
const detachEditor = attachGraphAnnotationEditor(editorContainer, notes)
await document.fonts.ready
layer.invalidateMeasurements()
```

This page is about the notes themselves. For a ready-made list where people write, filter
and finish notes, use [`GraphNotes`](../guides/explore.md#notes). It brings its own layer.

## Type, author, time and state

```ts
import type { GraphAnnotation } from '@graphspotlight/renderer'

const risk: GraphAnnotation = {
  id: 'generator',
  text: 'The generator is booked twice.',
  anchor: { type: 'node', id: 'power' },
  type: 'risk',
  author: 'Mira',
  createdAt: Date.now(),
  state: 'open',
  collapsed: false
}
```

- All of these are optional, and stored notes without them stay as they are.
- `type` is the `id` of one of the `types` that you pass to `createGraphAnnotationLayer`.
  Its name stands above the text, and its color fills the paper unless the note has a
  `color` of its own.
- `state` is `open` or `done`. A done note gets a check mark.
- `collapsed: true` shows a badge with the number of the note instead of its text. Badges
  at one node stand side by side. Notes are numbered in the order of the registry, and
  drawings without a text have no number.
- The layer does not show `author` and `createdAt`. `GraphNotes` lists them.
- `numbers: true` shows the number above every text, and `leaders: true` draws a line from
  each note to its place. `layer.setFilter()` shows only some notes, and
  `layer.setCurrent()` puts a frame around one.

## Boxes and arrows

Add `shape` to draw something along with the text. With an empty `text`, only
the shape appears. `color` is a hex color, black or white.

```ts
import type { GraphAnnotation } from '@graphspotlight/renderer'

const marks: GraphAnnotation[] = [
  {
    id: 'kitchen',
    text: 'Everything went dark',
    anchor: { type: 'world', position: { x: 230, y: 65 } },
    shape: { type: 'box', size: { width: 270, height: 100 } },
    color: '#b45309'
  },
  {
    id: 'cause',
    text: 'Switched on at 7:10',
    anchor: { type: 'world', position: { x: 60, y: 190 } },
    shape: { type: 'arrow', to: { type: 'node', id: 'kettle' } },
    color: '#dc2626'
  }
]
```

- A box has its middle at the anchor. Its size is in graph units, so it zooms
  with the graph. The text stands on its top border.
- An arrow runs from the anchor to `to`. Both can be a node, an edge or a fixed
  position. It stops at the edge of a node and follows it. While one of its ends
  is hidden, the arrow and its text are hidden too.
- For a note without a shape, `color` fills the paper. The text turns black or
  white, whichever is easier to read.

<a href="../../storybook/?path=/story/power-cut--mark-up-and-save" target="_self">Try it with a power cut</a>.
A box marks a fixed area. For a line that follows a set of nodes, use an
[outline](custom-layers.md#outline-any-set-of-nodes).

## Areas, lines and distances

Four more shapes mark what a box cannot. This one circles two rooms and
measures how far they are apart:

```ts
import type { GraphAnnotation } from '@graphspotlight/renderer'

const drawings: GraphAnnotation[] = [
  {
    id: 'wet',
    text: 'Wet floor',
    anchor: { type: 'world', position: { x: 40, y: 90 } },
    shape: { type: 'ellipse', size: { width: 180, height: 90 } },
    color: '#2563eb'
  },
  {
    id: 'loud',
    text: 'Too loud',
    anchor: { type: 'node', id: 'stage' },
    shape: {
      type: 'polygon',
      points: [
        { x: -90, y: -50 },
        { x: 90, y: -50 },
        { x: 0, y: 70 }
      ]
    },
    color: '#dc2626'
  },
  {
    id: 'cable',
    text: '',
    anchor: { type: 'node', id: 'stage' },
    shape: { type: 'distance', to: { type: 'node', id: 'bar' } }
  }
]
```

- `ellipse` has its middle at the anchor and a size in graph units, like a box.
- `polygon` needs at least three points and `freehand` at least two. Points are in
  graph units and count from the anchor. A drawing on a node therefore moves with
  the node. A freehand line is drawn as a smooth curve.
- The text of an area or a line stands on its top border.
- `distance` runs from the anchor to `to` and shows its length. At a node, the
  center counts. The number changes when a node moves, not when the graph zooms.

A distance is in graph units until you name your own unit. On a map, calculate it
from the two places instead of the length:

```ts
import {
  createGraphAnnotationLayer,
  createGraphAnnotations
} from '@graphspotlight/renderer'

const layer = createGraphAnnotationLayer({
  id: 'drawings',
  registry: createGraphAnnotations({ version: 1, annotations: drawings }),
  sourceContext: () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  }),
  // 10 graph units are one meter. `from` and `to` are there as well.
  formatDistance: ({ length }) => `${Math.round(length / 10)} m`
})
```

<a href="../../storybook/?path=/story/festival--mark-and-measure" target="_self">Try it with a festival</a>.
Drawings are saved with the view and appear in PNG, SVG and PDF like all other
annotations.

## Draw with a mouse, a pen or a finger

`attachGraphDrawing` lets people draw all shapes themselves. The drawings go into
your registry, and one history undoes drawings and changes of the graph:

```ts
import { bindHistoryKeys, createEditHistory } from '@graphspotlight/editing'
import { attachGraphDrawing } from '@graphspotlight/interactions'

const history = createEditHistory(engine.store)
const drawing = attachGraphDrawing(container, {
  engine,
  renderer,
  layer,
  annotations: notes,
  history,
  tool: 'freehand',
  color: '#dc2626',
  onCommit: () => localStorage.setItem('notes', JSON.stringify(notes.capture()))
})
bindHistoryKeys(container, history)

// From the buttons of your toolbar:
drawing.setTool('distance')
drawing.setTool('edit') // Select, move and reshape.
drawing.removeSelected()
drawing.setTool(null) // The graph gets the pointer back.
```

- `container` is the element of the graph. In React, take it from
  `getElement()` of the graph ref. `layer` shows the registry, as above, and
  `renderer` is the one that draws the graph.
- `freehand` follows the pointer. `ellipse` and `box` go from corner to corner,
  with Shift as a circle or a square. `arrow` and `distance` hold on to a node at
  each end.
- `polygon` takes one click per corner. A click on the first corner, a double
  click or Enter finishes it, and Backspace takes back a corner.
- Escape cancels an unfinished drawing.
- Once someone has used a pen, fingers move the graph, and a resting hand draws
  nothing.
- `drawing.add('ellipse')` puts a shape in the middle of the view, for people who
  do not use a pointer, and selects it.
- With `edit`, a click on the line or the text of a drawing selects it. People drag
  it, or one of its corners or ends. Arrow keys move it, with Shift they change
  its size, and Delete removes it. Inside an area, the graph still gets the click.
- What hangs on a node stays on it. A line or an area moves next to the node, and a
  box or an ellipse around a node changes only its size.
- The registry changes with every move of the pointer. Use `onCommit` to save. It
  runs once per finished drawing, and again after undo and redo.

<a href="../../storybook/?path=/story/zoo-walk--draw-and-measure" target="_self">Try it with a walk through the zoo</a>.
Loading another graph empties the history, but not the registry.

## Save notes with the view

Pass the registry to both functions:

```ts
import { captureSavedView, restoreSavedView } from '@graphspotlight/engine'

const json = JSON.stringify(captureSavedView(engine, { annotations: notes }))
restoreSavedView(engine, json, { annotations: notes })
```

Restoring replaces all notes in the registry. Broken notes are found before
anything changes. A view that was saved without notes leaves the current ones
alone. `createSavedViewHistory` takes the same option.

## Details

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
also reserve worst-case escaping/structural capacity. Each point of a drawing
counts as 64 units, so about 31,000 points fit by default. Annotation world points
are limited to absolute 100000000 units and CSS offsets to 10000px. These are
annotation safety limits; the graph keeps its own coordinate model. Unusable
owner geometry receives an explicit `invalid-geometry` status. Source/view
indexing and native path preparation still scale with graph and route size.

The layer measures text with a Canvas of its own. Pass `measureText` to use
another measurer. It must measure with `textAlign = 'center'`, because the paper
fits the extents to both sides.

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
validates JSON or unknown data. Graph JSON does not include notes. A saved view
includes them only when you pass the registry. Notes are replaced after the
rest of the view, and the two do not form an atomic transaction: existing
structured SavedView failures still apply. No browser storage or network writes
are hidden.

The annotation Canvas layer participates in PNG and its safe vector hook in SVG.
The DOM editor is excluded. Existing `layers` options control inclusion. Selection
exports include source notes only when their owner appears in the export
snapshot. World notes have no implicit selected-owner membership and remain
eligible within the crop. Set `makeRoom: true` so that
`fitToView({ extent: 'rendered' })` and the picture of a whole graph include all
notes. By default they do not enlarge the picture, and outlying boxes may clip, as reported by existing unbounded-layer metadata. JSON is the
lossless export of all notes and full text. Visual export's `empty` flag still
describes graph items.
