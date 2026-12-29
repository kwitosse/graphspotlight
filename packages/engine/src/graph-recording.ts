import type { GraphEngine } from './graph-engine.js'
import { graphSurface } from './graph-items.js'
import { getViewParts } from './view-parts.js'

export interface GraphRecordingOptions {
  /** Stops by itself after this time. Without it, call `stop()`. */
  readonly durationMs?: number
  /**
   * Plays the timeline of the graph once from its beginning and stops one second
   * after its end.
   */
  readonly timeline?: boolean
  /** Pictures per second. Defaults to 30. */
  readonly frameRate?: number
  /** Defaults to the background of the graph, or of the page behind it. */
  readonly backgroundColor?: string
  /** More bits look sharper and make a larger file. Fits the size by default. */
  readonly bitsPerSecond?: number
}

export interface GraphVideo {
  readonly blob: Blob
  /** The format that this browser could record, such as `video/mp4`. */
  readonly type: string
  readonly extension: 'mp4' | 'webm'
  readonly width: number
  readonly height: number
  readonly durationMs: number
  /** Downloads the video. Adds the extension to the name, `graph` by default. */
  save(name?: string): void
}

export interface GraphRecording {
  /** The video, once the recording has stopped. */
  readonly finished: Promise<GraphVideo>
  /** Stops now and returns the video. */
  stop(): Promise<GraphVideo>
}

/**
 * MP4 with H.264 first, because presentations and messengers play it. Browsers
 * without it record WebM, and MP4 with another codec is the last resort.
 */
const TYPES = [
  'video/mp4;codecs=avc1',
  'video/mp4;codecs=avc1.42E01E',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4'
]

const recordingType = (): string | undefined =>
  typeof MediaRecorder === 'function' &&
  typeof HTMLCanvasElement === 'function' &&
  typeof HTMLCanvasElement.prototype.captureStream === 'function'
    ? TYPES.find((type) => MediaRecorder.isTypeSupported(type))
    : undefined

/** Whether this browser can record a video. Use it to hide a button. */
export const canRecordGraph = (): boolean => recordingType() !== undefined

/**
 * Records what the canvas shows as a video: nodes, edges, labels, own Canvas
 * drawings and the grid, with every movement. HTML on top of the graph, such as
 * cards and controls, is not part of it. The recorder loads at the first call.
 */
export function recordGraph<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphRecordingOptions = {}
): GraphRecording {
  for (const name of ['durationMs', 'frameRate', 'bitsPerSecond'] as const) {
    const value = options[name]
    if (value !== undefined && !(value > 0 && Number.isFinite(value)))
      throw new RangeError(`${name} must be a positive number.`)
  }
  const surface = graphSurface(engine)
  if (!surface) throw new Error('Show the graph before you record it.')
  const type = recordingType()
  if (type === undefined)
    throw new Error(
      'This browser cannot record a video. Ask canRecordGraph() before you offer it.'
    )
  const timeline = options.timeline && getViewParts(engine).get('time')
  if (options.timeline && !timeline)
    throw new Error('Add a timeline to the graph before you record it.')

  let end!: () => void
  const stopping = new Promise<void>((resolve) => {
    end = resolve
  })
  const finished = import('./graph-recording-kernel.js').then(({ record }) =>
    record(engine, surface, options, type, stopping, timeline || undefined)
  )
  return {
    finished,
    stop() {
      end()
      return finished
    }
  }
}
