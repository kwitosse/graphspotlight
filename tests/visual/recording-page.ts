// Runs in the browser: records a small graph and looks at the video.
import {
  attachGraphGrid,
  attachGraphTimeline,
  canRecordGraph,
  createGraphEngine,
  recordGraph,
  type GraphVideo
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

export type Color = readonly number[]
export interface Film {
  readonly type: string
  readonly width: number
  readonly height: number
  readonly durationMs: number
  /** What a player shows as the length, in seconds. */
  readonly length: number
  /** Colors at the asked moments, from 0 to 1, for each asked point. */
  readonly colors: readonly (readonly Color[])[]
}

const VIEW = { width: 400, height: 300 }

function show(kind: 'canvas' | 'webgl', theme?: { backgroundColor: string }) {
  document.body.innerHTML =
    '<style>body{margin:0;background:#003300}#graph{width:400px;height:300px}</style><div id="graph"></div>'
  const renderer =
    kind === 'canvas' ? new CanvasGraphRenderer() : new WebGLGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'a', position: { x: -100, y: 0 }, data: 2000 },
        { id: 'b', position: { x: 100, y: 0 }, data: 2010 }
      ],
      edges: []
    },
    theme: {
      backgroundColor: '#fff7e0',
      node: { fill: '#ff0000', stroke: '#ff0000', radius: 30 },
      ...theme
    },
    viewport: {
      ...VIEW,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 8
    }
  })
  const host = document.querySelector<HTMLElement>('#graph')!
  engine.mount(host)
  engine.render()
  return { engine, host, renderer }
}

async function look(
  video: GraphVideo,
  moments: readonly number[],
  points: readonly (readonly [number, number])[]
): Promise<Film> {
  const player = document.createElement('video')
  player.muted = true
  player.src = URL.createObjectURL(video.blob)
  await new Promise((resolve, reject) => {
    player.onloadeddata = resolve
    player.onerror = () => reject(new Error(player.error?.message))
  })
  const length = player.duration
  const canvas = document.createElement('canvas')
  canvas.width = VIEW.width
  canvas.height = VIEW.height
  const context = canvas.getContext('2d')!
  const colors: Color[][] = []
  for (const moment of moments) {
    // `seeked` alone can come before the player shows the new picture.
    const seeked = new Promise((resolve) =>
      player.requestVideoFrameCallback(resolve)
    )
    player.currentTime = Math.max(0.001, moment * (video.durationMs / 1000))
    await seeked
    context.drawImage(player, 0, 0, VIEW.width, VIEW.height)
    colors.push(
      points.map(([x, y]) => [
        ...context.getImageData(x, y, 1, 1).data.slice(0, 3)
      ])
    )
  }
  const { type, width, height, durationMs } = video
  return { type, width, height, durationMs, length, colors }
}

const COLORS_OF_CAMERA = [
  [100, 150],
  [200, 150],
  [10, 10]
] as const

const pause = (time: number) =>
  new Promise((resolve) => setTimeout(resolve, time))

const recordings = {
  canRecord: canRecordGraph,
  /** Where a picture moves with HTML cards, and the camera never rests. */
  async cards() {
    await loadLargeGraphTools()
    const { engine, renderer } = show('canvas')
    renderer.addLayer({
      id: 'graphspotlight-node-content',
      type: 'html',
      mount: () => {}
    })
    // Few cards are painted again in each frame anyway.
    engine.store.applyBatch(
      Array.from({ length: 1_000 }, (_, i) => ({
        type: 'add-node' as const,
        node: { id: `other${i}`, position: { x: i, y: 5_000 } }
      }))
    )
    engine.render()
    const recording = recordGraph(engine, { durationMs: 1600 })
    const start = performance.now()
    let isDone = false
    const move = () => {
      if (isDone) return
      const time = performance.now() - start
      const x = time < 800 ? 0 : 100
      engine.setViewport({ center: { x: x + Math.sin(time / 50), y: 0 } })
      requestAnimationFrame(move)
    }
    move()
    const video = await recording.finished
    isDone = true
    return look(video, [0.1, 0.9], COLORS_OF_CAMERA)
  },
  /** Moves the camera by 100 after half of the time. */
  async camera(kind: 'canvas' | 'webgl') {
    const { engine, renderer } = show(kind)
    const recording = recordGraph(engine, { durationMs: 1600 })
    await pause(900)
    engine.setViewport({ center: { x: 100, y: 0 } })
    const film = await look(
      await recording.finished,
      [0.1, 0.9],
      COLORS_OF_CAMERA
    )
    return {
      ...film,
      backend:
        renderer instanceof WebGLGraphRenderer ? renderer.backend : 'canvas'
    }
  },
  /** Stopped by hand, with a grid, and without a background of its own. */
  async stopped() {
    const { engine } = show('canvas', { backgroundColor: 'transparent' })
    attachGraphGrid(engine, {
      pattern: 'lines',
      size: 100,
      color: '#0000ff',
      opacity: 1,
      thickness: 8
    })
    const recording = recordGraph(engine)
    await pause(600)
    return look(
      await recording.stop(),
      [0.5],
      [
        [100, 60],
        [40, 90]
      ]
    )
  },
  /** One run of a timeline that stands at its end before. */
  async timeline(selectSpan: boolean) {
    const { engine, host } = show('canvas')
    const element = document.createElement('div')
    host.append(element)
    const timeline = attachGraphTimeline(element, engine, {
      nodeTime: ({ data }) => data as number,
      playDurationMs: 800,
      selectSpan
    })
    const film = await look(
      await recordGraph(engine, { timeline: true }).finished,
      [0.1, 0.95],
      [
        [100, 150],
        [300, 150]
      ]
    )
    return { ...film, playing: timeline.isPlaying() }
  },
  /** Stopped before the recorder has loaded. */
  async atOnce() {
    const { engine } = show('canvas')
    return look(await recordGraph(engine).stop(), [0.5], [[100, 150]])
  },
  async destroyed(after: number) {
    const { engine } = show('canvas')
    const recording = recordGraph(engine)
    await pause(after)
    engine.destroy()
    return look(await recording.finished, [0.1], [[100, 150]])
  },
  /** The browser would stop it without saying why. */
  async foreignImage() {
    const { engine, host } = show('canvas')
    const canvas = host.querySelector('canvas')!
    const image = new Image()
    image.src = 'http://other.test/picture.png'
    await image.decode()
    engine.onLifecycle('render:after', () =>
      canvas.getContext('2d')!.drawImage(image, 0, 0)
    )
    return recordGraph(engine).finished.then(
      () => 'recorded',
      (error: Error) => error.message
    )
  }
}

declare global {
  interface Window {
    recordings: typeof recordings
  }
}
window.recordings = recordings
