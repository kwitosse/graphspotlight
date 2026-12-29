// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import {
  canRecordGraph,
  createGraphEngine,
  recordGraph,
  type GraphRecording,
  type GraphRecordingOptions,
  type GraphVideo
} from '@graphspotlight/engine'
import type { GraphRenderer } from '@graphspotlight/renderer'

// tests/visual/recording.spec.ts records real videos in a browser.

function show(isMounted = true) {
  const renderer: GraphRenderer = {
    mount: vi.fn(),
    unmount: vi.fn(),
    resize: vi.fn(),
    render: vi.fn(),
    pick: () => null
  }
  const engine = createGraphEngine({
    renderer,
    graph: { nodes: [{ id: 'a', position: { x: 0, y: 0 } }], edges: [] }
  })
  if (isMounted) engine.mount(document.createElement('div'))
  return engine
}

/** A browser that records this format. Without one, it cannot record at all. */
function addRecorder(type?: string) {
  const value =
    type === undefined
      ? undefined
      : class {
          static isTypeSupported = (asked: string) => asked.startsWith(type)
        }
  Object.assign(globalThis, { MediaRecorder: value })
  HTMLCanvasElement.prototype.captureStream = vi.fn()
}

describe('recordGraph', () => {
  it('says when the browser cannot record', () => {
    addRecorder()
    expect(canRecordGraph()).toBe(false)
    expect(() => recordGraph(show())).toThrow(/cannot record a video/)
    addRecorder('video/ogg')
    expect(canRecordGraph()).toBe(false)
  })

  it('knows a browser that records WebM only', () => {
    addRecorder('video/webm')
    expect(canRecordGraph()).toBe(true)
  })

  it('needs a graph on the page', () => {
    addRecorder('video/mp4')
    expect(() => recordGraph(show(false))).toThrow(/Show the graph/)
  })

  it('needs a timeline to record one', () => {
    addRecorder('video/mp4')
    expect(() => recordGraph(show(), { timeline: true })).toThrow(
      /Add a timeline/
    )
  })

  it.each<GraphRecordingOptions>([
    { durationMs: 0 },
    { frameRate: -1 },
    { bitsPerSecond: Number.NaN }
  ])('refuses %o', (options) => {
    addRecorder('video/mp4')
    expect(() => recordGraph(show(), options)).toThrow(RangeError)
  })

  it('passes a failure on to everyone who waits for the video', async () => {
    addRecorder('video/mp4')
    const recording: GraphRecording = recordGraph(show())
    const video: Promise<GraphVideo> = recording.stop()
    // Nothing in this test has a size.
    await expect(video).rejects.toThrow(/no size/)
    await expect(recording.finished).rejects.toThrow(/no size/)
  })
})
