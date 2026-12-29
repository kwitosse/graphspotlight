import { recordedCanvases } from '@graphspotlight/renderer/internal'

import type { GraphEngine } from './graph-engine.js'
import type { GraphRecordingOptions, GraphVideo } from './graph-recording.js'
import type { ViewPart } from './view-parts.js'

/** Encoders refuse more, and no screen shows more. */
const MAX_SIDE = 3840
/** Thin lines and small text need more than the default of the browsers. */
const BITS_PER_PIXEL = 0.15
/** So that people can look at the last moment of a timeline. */
const LAST_MOMENT_MS = 1000

/** The drawing and the grid behind it, in paint order. No lens, no cards. */
const CANVASES =
  ':scope > canvas, :scope > [data-graphora-renderer] canvas' as const

const nextFrame = (window: Window) =>
  new Promise((resolve) => window.requestAnimationFrame(resolve))

/** A graph without a background shows the color of the page. */
function pageColor(surface: HTMLElement): string {
  const window = surface.ownerDocument.defaultView!
  for (
    let element: HTMLElement | null = surface;
    element;
    element = element.parentElement
  ) {
    const { backgroundColor } = window.getComputedStyle(element)
    if (
      backgroundColor &&
      backgroundColor !== 'transparent' &&
      backgroundColor !== 'rgba(0, 0, 0, 0)'
    )
      return backgroundColor
  }
  return '#ffffff'
}

export async function record<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  surface: HTMLElement,
  options: GraphRecordingOptions,
  type: string,
  stopping: Promise<void>,
  timeline: ViewPart | undefined
): Promise<GraphVideo> {
  const document = surface.ownerDocument
  const window = document.defaultView!
  const { frameRate = 30 } = options
  const { width, height } = surface.getBoundingClientRect()
  if (!(width > 0 && height > 0))
    throw new Error('The graph has no size, so there is nothing to record.')
  const ratio = Math.min(
    window.devicePixelRatio || 1,
    MAX_SIDE / Math.max(width, height)
  )
  const output = document.createElement('canvas')
  // Many encoders accept even numbers only.
  output.width = Math.max(2, Math.round((width * ratio) / 2) * 2)
  output.height = Math.max(2, Math.round((height * ratio) / 2) * 2)
  const context = output.getContext('2d', { alpha: false })
  if (!context) throw new Error('A video needs a 2D canvas context.')
  const behind = options.backgroundColor ?? pageColor(surface)

  const canvases = () =>
    Array.from(surface.querySelectorAll<HTMLCanvasElement>(CANVASES)).filter(
      ({ width, height, offsetParent }) =>
        width > 0 && height > 0 && offsetParent !== null
    )
  const draw = () => {
    context.fillStyle = behind
    context.fillRect(0, 0, output.width, output.height)
    if (options.backgroundColor === undefined) {
      context.fillStyle = engine.getTheme().backgroundColor
      context.fillRect(0, 0, output.width, output.height)
    }
    for (const canvas of canvases()) {
      // The graph can get another size meanwhile. The video keeps its own.
      const scale = Math.min(
        output.width / canvas.width,
        output.height / canvas.height
      )
      const [across, down] = [canvas.width * scale, canvas.height * scale]
      context.drawImage(
        canvas,
        (output.width - across) / 2,
        (output.height - down) / 2,
        across,
        down
      )
    }
  }
  const usesWebgl = () =>
    canvases().some(
      (canvas) =>
        canvas.getAttribute('data-graphora-renderer-layer') === 'webgl'
    )

  // Browsers empty a WebGL canvas once they have shown it, so it can only be
  // copied right after the drawing.
  const stopRender = engine.onLifecycle('render:after', draw)
  let frame = 0
  let stream: MediaStream | undefined
  const cleanup: (() => void)[] = [
    stopRender,
    () => window.cancelAnimationFrame(frame),
    () => stream?.getTracks().forEach((track) => track.stop())
  ]
  // From here on, the canvases stay complete while the camera moves.
  const recorded = canvases()
  for (const canvas of recorded) recordedCanvases.add(canvas)
  cleanup.push(() => {
    for (const canvas of recorded) recordedCanvases.delete(canvas)
  })
  try {
    const run = timeline?.run?.()
    if (timeline && !run)
      throw new Error('The timeline has no moments to record.')
    // The timeline and everything else that waits for a frame come first.
    await nextFrame(window)
    await nextFrame(window)
    // Draws at once, also on a busy machine. A video must not start black.
    engine.render()
    if (!usesWebgl()) draw()
    try {
      context.getImageData(0, 0, 1, 1)
    } catch {
      throw new Error(
        'The graph shows an image from another website, so the browser does not let it be recorded.'
      )
    }

    stream = output.captureStream(frameRate)
    const recorder = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond:
        options.bitsPerSecond ??
        Math.max(
          2_500_000,
          output.width * output.height * frameRate * BITS_PER_PIXEL
        )
    })
    const parts: Blob[] = []
    recorder.addEventListener('dataavailable', ({ data }) => parts.push(data))
    const stopped = new Promise<void>((resolve, reject) => {
      recorder.addEventListener('stop', () => resolve())
      recorder.addEventListener('error', (event) =>
        reject(
          new Error('The browser stopped the recording.', {
            cause: (event as ErrorEvent).error
          })
        )
      )
    })
    let end!: () => void
    const ended = new Promise<void>((resolve) => {
      end = resolve
    })
    void stopping.then(end)
    cleanup.push(
      engine.onLifecycle('engine:destroyed', () => {
        // The recorder still takes a moment to stop.
        window.cancelAnimationFrame(frame)
        end()
      })
    )

    recorder.start()
    const startedAt = window.performance.now()
    const wait = (time: number) => {
      const timer = window.setTimeout(end, time)
      cleanup.push(() => window.clearTimeout(timer))
    }
    if (options.durationMs !== undefined) wait(options.durationMs)
    run?.play()
    let runs = run !== undefined && run !== null
    const step = () => {
      frame = window.requestAnimationFrame(step)
      // Also without a new drawing, because a video needs pictures all the time,
      // and because highlights fade in without one.
      if (usesWebgl()) context.drawImage(output, 0, 0, 1, 1, 0, 0, 1, 1)
      else draw()
      if (runs && !run!.isPlaying()) {
        runs = false
        wait(LAST_MOMENT_MS)
      }
    }
    step()
    await Promise.race([ended, stopped])
    // A recording that stops at once would have no picture.
    if (window.performance.now() - startedAt < 200)
      await new Promise((resolve) => window.setTimeout(resolve, 200))
    const durationMs = window.performance.now() - startedAt
    if (recorder.state !== 'inactive') recorder.stop()
    await stopped

    const extension = type.startsWith('video/mp4') ? 'mp4' : 'webm'
    const plainType = `video/${extension}`
    const blob = new Blob(parts, { type: plainType })
    if (blob.size === 0) throw new Error('The browser recorded nothing.')
    return {
      blob,
      type: plainType,
      extension,
      width: output.width,
      height: output.height,
      durationMs,
      save(name = 'graph') {
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${name}.${extension}`
        link.click()
        // Some browsers read the file only after the click.
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
    }
  } finally {
    for (const clean of cleanup) clean()
  }
}
