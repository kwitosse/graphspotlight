---
title: Save a Graph as a Video in the Browser
description: Record a moving graph or one run of its timeline as an MP4 or WebM video with recordGraph, without a server or a screen recorder.
---

# Video export

`recordGraph()` saves what the canvas shows as a video, with every movement: layouts,
the camera, highlights and the timeline. Nothing leaves the browser.
<a href="../../storybook/?path=/story/video--save-a-video" target="_self">Try it in Storybook</a>.

```ts
import { recordGraph, type GraphEngine } from '@graphspotlight/engine'

export async function saveClip(engine: GraphEngine) {
  const recording = recordGraph(engine, { durationMs: 5000 })
  const video = await recording.finished
  video.save('my-graph')
}
```

In React, Vue and Svelte you get the engine with `getEngine()` on the ref of `Graph`, in
Angular from its `ready` output. Call `recordGraph` once the graph is on the page.

Leave out `durationMs` to record until you stop:

```ts
const recording = recordGraph(engine)
const stopButton = document.querySelector<HTMLButtonElement>('#stop')!

stopButton.onclick = async () => {
  const video = await recording.stop()
  video.save('my-graph')
}
```

## Record the timeline

With a [timeline](../guides/timeline.md) on the graph, `timeline: true` goes back to the
beginning, plays it once and stops one second after the end:

```ts
const video = await recordGraph(engine, { timeline: true }).finished
```

The timeline decides how long that takes, with `playDurationMs`. The slider itself is not in
the video.

## Options and result

| Option            | What it does                                                          |
| ----------------- | --------------------------------------------------------------------- |
| `durationMs`      | Stops by itself after this time                                       |
| `timeline`        | Records one run of the timeline                                       |
| `frameRate`       | Pictures per second. Defaults to 30.                                  |
| `backgroundColor` | Defaults to the background of the graph, or of the page behind it     |
| `bitsPerSecond`   | More looks sharper and makes a larger file. Fits the size on its own. |

The video has a `blob` for an upload, its `type`, `extension`, `width`, `height` and
`durationMs`, and `save(name)` for a download.

## Which format you get

The browser decides. `recordGraph` asks for MP4 with H.264 first, because presentations and
messengers play it, and takes WebM where the browser has no such recorder. So do not write
the extension yourself: `save` adds the right one, and `video.extension` tells it.

A browser that cannot record makes `recordGraph` throw. Hide the button there:

```ts
import { canRecordGraph } from '@graphspotlight/engine'

const recordButton = document.querySelector<HTMLButtonElement>('#record')!
recordButton.hidden = !canRecordGraph()
```

## Good to know

- The video has the size of the graph on the page, in the pixels of the screen, and at most
  3840 pixels on the longer side. For a sharper video, make the graph larger. When its size
  changes during the recording, the video keeps its own.
- HTML is not part of it: cards from your own components, legends, buttons, tooltips and the
  map behind a graph. The [grid](../guides/editing.md#show-a-grid-behind-the-graph) is.
- Keep the tab visible. Browsers stop drawing in a hidden tab, and the video then shows a
  still picture.
- Images from another website need permission from that website (CORS). With an image that
  shows only because of `imagesWithoutCors`, the recording fails and says so.
- For a still picture, see [image export](bitmap-export.md).
