---
title: Share a Graph Finding Step by Step
description: Turn an investigation into an ordered list of graph views that someone else with the same data can step through.
---

# Investigation stories

An investigation story hands a finding to someone else as an ordered list of steps. Use it when the receiver has compatible data; it is an application recipe, not a package.

Each step is an existing [saved view](./saved-views.md) (camera,
filters, selection and focus), an existing [annotations](./annotations.md)
document (notes anchored to a node, an edge or a world position) and a short
explanation. The receiver opens the story with compatible data and follows the
steps with Previous, Next and Reset.

Stories are an **application recipe**, not a package: the format and the player
live in
`examples/shared/investigation-story.ts`.
Copy and adapt it. Playback goes through your app's `SavedViewHistory`, so there
is no second history engine, store or runtime.

Try it in the
[investigation story example](../../vanilla/investigation-story/index.html):
open the sample story, press **Next**, then **Load newer data (Ledger retired)**
and step again.

## The file

A story is versioned local JSON. It is saved as a file or pasted, never put into
a URL, because IDs and notes can be private.

```json
{
  "format": "graphora.investigation-story",
  "version": 1,
  "title": "Why checkout requests stall",
  "dataset": {
    "id": "example.service-dependencies",
    "revision": "Service inventory 2026-11-27",
    "fingerprint": "fnv1a32:9n:9e:…"
  },
  "requires": {
    "filterCodecs": ["example.hide-team.v1"],
    "edgeAggregationCodecs": [],
    "presentationCodecs": [],
    "layouts": []
  },
  "steps": [
    {
      "id": "payment-cycle",
      "title": "Ledger writes back into Orders",
      "text": "Orders → Payments → Ledger → Orders is a dependency cycle.",
      "view": { "version": 1, "camera": { "…": "SavedView v1" } },
      "annotations": {
        "version": 1,
        "annotations": [
          {
            "id": "cycle",
            "text": "Cycle closes here",
            "anchor": { "type": "node", "id": "ledger" }
          }
        ]
      }
    }
  ]
}
```

- `dataset.id` is your app's identity for the data. `revision` is the data state
  a person can read, for example an export date. `fingerprint` hashes node IDs
  and edge IDs with endpoints only; labels and attributes are never read.
- `requires` lists every codec and layout the steps use. It is derived from the
  steps, and a header that disagrees with them is rejected.
- Filters are stored as codec descriptors, never as functions. A codec ID
  carries its version (`example.hide-team.v1`), so a changed codec is a
  different, unknown ID.

## Check before restoring

```ts
import { createSavedViewHistory } from '@graphspotlight/engine'
import { createGraphAnnotations } from '@graphspotlight/renderer'
import {
  createInvestigationStoryPlayer,
  diagnoseInvestigationStory,
  parseInvestigationStory
} from './investigation-story.js'

const story = parseInvestigationStory(fileText) // format, version, limits
const options = {
  dataset: { id: 'example.service-dependencies', revision: loadedRevision },
  savedView: { codecs: appFilterCodecs, filterCodecIds }
}
const diagnosis = diagnoseInvestigationStory(story, engine, options)
// diagnosis.status: 'ready' | 'stale' | 'blocked', per step and per story

const notes = createGraphAnnotations()
const history = createSavedViewHistory(engine, options.savedView)
const player = createInvestigationStoryPlayer(story, {
  engine,
  annotations: notes,
  history,
  diagnosis: options
})
const result = player.next()
if (result && !result.applied && result.reason === 'needs-confirmation') {
  // Show result.diagnosis.issues, then on explicit consent:
  player.goTo(result.index, { acceptStale: true })
}
player.reset() // the reader's own view and notes from before the story
```

`parseInvestigationStory` rejects unknown versions, unknown fields, empty
stories and documents over 4 MiB before anything is restored.
`diagnoseInvestigationStory` only reads the engine snapshot. It reports:

| Code                              | Severity | Scope | Meaning                                              |
| --------------------------------- | -------- | ----- | ---------------------------------------------------- |
| `dataset-mismatch`                | blocking | story | The story was written for another dataset.           |
| `dataset-changed`                 | stale    | story | Same dataset, different node or edge IDs.            |
| `unknown-filter-codec`            | blocking | step  | The app has no codec with that ID (and version).     |
| `filter-codec-rejected`           | blocking | step  | The codec exists but rejects the saved config.       |
| `unknown-edge-aggregation-codec`  | blocking | step  | Edge aggregation codec is not registered.            |
| `unknown-presentation-codec`      | blocking | step  | Presentation codec is not registered.                |
| `unknown-layout`                  | blocking | step  | The saved layout ID is not registered.               |
| `missing-nodes` / `missing-edges` | stale    | step  | Positions or selection refer to IDs no longer there. |
| `missing-annotation-anchors`      | stale    | step  | A note's node or edge anchor is gone.                |

A blocked step is never restored. A stale step is restored only after
`acceptStale: true`; missing items are skipped and the restore result lists
them. The player diagnoses again on every step, so data loaded after opening
the story is respected.

## What navigation does and does not do

- Each applied step is an ordinary `SavedViewHistory` entry. History back and
  forward keep working across story steps.
- Navigation restores views and replaces the notes. It never reloads, edits or
  reverts graph data, so it is not a data undo. A data edit made while reading
  stays when you go back.
- The camera moves only when the reader navigates. There is no autoplay and no
  camera animation, which also respects reduced motion.
- Notes are anchored to a node, an edge or a world position. A note whose item
  is gone stays hidden and is reported, rather than drifting to another place.

## Out of scope

Hosting, collaboration, publishing and messaging are separate, later work. A
story file is shared by the people who already share the data.
