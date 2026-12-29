// Runs in the browser: a graph with too many long edges to paint in one frame.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { GRAPHORA_STYLE_ATTRIBUTE as STYLE } from '@graphspotlight/renderer'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

const host = document.querySelector<HTMLElement>('#graph')!
const LARGE = { nodes: 30_000, edges: 100_000, opacity: 0.02, curves: 40 }
/** Few items, but their lines take longer than a frame. */
const BUSY = { nodes: 3_000, edges: 42_000, opacity: 0.04, curves: Infinity }

/** Drawn instances of each call, and whether long lines were left out. */
const draws: { readonly count: number; readonly thinned: boolean }[] = []

/** Records draws. With `all`, the shader never leaves out a line. */
function watch(all: boolean): void {
  const context = WebGL2RenderingContext.prototype
  const { getUniformLocation, uniform1f, drawArraysInstanced } = context
  const limits = new WeakSet<WebGLUniformLocation>()
  let thinned = false
  context.getUniformLocation = function (program, name) {
    const location = getUniformLocation.call(this, program, name)
    if (location && name === 'uLongest') limits.add(location)
    return location
  }
  context.uniform1f = function (location, value) {
    if (location && limits.has(location)) {
      if (all) value = 0
      thinned = value > 0
    }
    uniform1f.call(this, location, value)
  }
  context.drawArraysInstanced = function (mode, first, count, instances) {
    draws.push({ count: instances, thinned })
    drawArraysInstanced.call(this, mode, first, count, instances)
  }
}

let engine: GraphEngine
function draw(all: boolean, size = LARGE): void {
  watch(all)
  let state = 7
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647
  engine = createGraphEngine({
    graph: {
      nodes: Array.from({ length: size.nodes }, (_, index) => ({
        id: index,
        position: { x: (next() - 0.5) * 6000, y: (next() - 0.5) * 4500 },
        attributes: { [STYLE]: { radius: 5, strokeWidth: 0 } }
      })),
      edges: Array.from({ length: size.edges }, (_, index) => ({
        id: `e${index}`,
        source: Math.floor(next() * size.nodes),
        target: Math.floor(next() * size.nodes),
        attributes: {
          [STYLE]: {
            strokeWidth: 1,
            opacity: size.opacity,
            ...(index % 100 === 1 ? { strokeDash: [6, 4] } : {}),
            endMarker: { shape: 'none' as const },
            shape:
              index % size.curves === 1 ? ('curve' as const) : ('line' as const)
          }
        }
      }))
    },
    renderer: createGraphRenderer({ renderer: 'webgl', pixelRatio: () => 1 }),
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom: 0.1,
      minZoom: 0.01,
      maxZoom: 100
    }
  })
  engine.mount(host)
}

/**
 * Moves the camera for ten frames. The clock says that each one was slow, so
 * that a fast computer leaves out long lines as well.
 */
async function move(): Promise<void> {
  let now = performance.now()
  performance.now = () => (now += 30)
  for (let step = 1; step <= 10; step++) {
    api.camera(step * 20, 0, 0.1 + step / 200)
    await new Promise(requestAnimationFrame)
  }
  delete (performance as { now?: unknown }).now
}

/** Moves through these cameras, and returns what each of them showed. */
async function film(
  cameras: readonly (readonly [number, number, number])[]
): Promise<{ picture: string; count: number }[]> {
  const frames: { picture: string; count: number }[] = []
  // Without a graphics card, a frame can take longer than a movement rests.
  const { setTimeout } = window
  window.setTimeout = ((run: TimerHandler, delay = 0) =>
    setTimeout(run, delay * 100)) as typeof setTimeout
  let now = performance.now()
  performance.now = () => now
  for (const camera of cameras) {
    draws.length = 0
    now += 16
    api.camera(...camera)
    await new Promise(requestAnimationFrame)
    // The browser clears a WebGL canvas after the frame.
    const picture = document.createElement('canvas')
    picture.width = host.clientWidth
    picture.height = host.clientHeight
    const context = picture.getContext('2d')!
    context.fillStyle = 'white'
    context.fillRect(0, 0, picture.width, picture.height)
    for (const canvas of host.querySelectorAll('canvas'))
      if (canvas.getContext('webgl2'))
        context.drawImage(canvas, 0, 0, picture.width, picture.height)
    frames.push({
      picture: picture.toDataURL(),
      count: draws.reduce((sum, { count }) => sum + count, 0)
    })
  }
  window.setTimeout = setTimeout
  delete (performance as { now?: unknown }).now
  return frames
}

const api = {
  move,
  film,
  drawBusy: () => draw(false, BUSY),
  draw,
  camera: (x: number, y: number, zoom: number) =>
    engine.setViewport({ center: { x, y }, zoom }),
  hover: (id: number | null) =>
    engine.setInteractionState({ hoveredNodeId: id }),
  drag: (id: number, x: number, y: number) =>
    engine.updateNodePosition(id, { x, y }),
  draws: () => draws.splice(0),
  first: () => draws[0]
}
declare global {
  interface Window {
    large: typeof api
  }
}
window.large = api
