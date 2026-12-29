// Runs in the browser: changes a graph at random and compares each partly
// painted picture with a complete one.
import type { GraphBatchOperation } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  type CanvasNodeVisual,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

import { hasNear } from './pixels'

export interface PartialPaintResult {
  readonly steps: number
  /** Steps that painted only a part of the page. */
  readonly partial: number
  /** Most pixels of one step that differ clearly from a complete picture. */
  readonly wrong: number
}

interface Options {
  readonly seed: number
  readonly shape: 'line' | 'mixed'
  readonly raise: boolean
  readonly labels: boolean
  readonly pixelRatio: number
  /** Give every third node a drawing of the app, far outside its circle. */
  readonly own?: boolean
  /** These drawings also show whether any node is under the pointer. */
  readonly depends?: boolean
  /** Many nodes and no edges. */
  readonly loose?: boolean
  /** Measure nodes at random, as HTML cards do, below an HTML layer. */
  readonly measured?: boolean
  /** Add nodes and edges in most steps. */
  readonly grow?: boolean
  /** So few items that changes fade in. Every other fade is cut short. */
  readonly fade?: boolean
  /** Remove nodes with their edges, and single edges, in most steps. */
  readonly shrink?: boolean
}

async function run(options: Options) {
  const {
    seed,
    shape,
    raise,
    labels,
    pixelRatio,
    own,
    measured,
    grow,
    shrink,
    depends,
    loose,
    fade
  } = options
  await loadLargeGraphTools()
  let state = seed
  const next = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const below = (limit: number) => Math.floor(next() * limit)
  const pick = <T>(values: readonly T[]) => values[below(values.length)]
  const place = () => ({ x: below(2000) - 1000, y: below(1500) - 750 })

  const newNode = (index: number) => ({
    id: `n${index}`,
    position: place(),
    ...(labels && next() < 0.5 ? { label: `Node ${index}` } : {}),
    attributes: {
      [STYLE]: {
        radius: 5 + below(14),
        opacity: pick([1, 1, 0.6]),
        fill: pick(['#2563eb', '#f97316', '#16a34a']),
        shape: pick(['circle', 'square', 'hexagon', 'diamond'] as const),
        ...(next() < 0.1 ? { badges: [{ text: '3' }] } : {})
      }
    }
  })
  const count = loose ? 2400 : shrink ? 1600 : fade ? 400 : 900
  const nodes = Array.from({ length: count }, (_, index) => newNode(index))
  const newEdge = (index: number) => ({
    id: `e${index}`,
    source: pick(nodes).id,
    target: nodes[below(shape === 'line' ? nodes.length : 300)].id,
    attributes: {
      [STYLE]: {
        strokeWidth: 0.5 + below(4),
        opacity: pick([1, 0.5]),
        shape: shape === 'line' ? 'line' : pick(['line', 'line', 'curve']),
        ...(next() < 0.1 ? { strokeDash: [6, 4] } : {}),
        endMarker: {
          shape: pick(['triangle', 'circle', 'diamond', 'bar'] as const),
          size: 6 + below(8)
        }
      }
    }
  })
  const edges = Array.from(
    { length: loose ? 0 : fade ? 800 : 1500 },
    (_, index) => newEdge(index)
  )
  let nextNode = nodes.length
  let nextEdge = edges.length
  /** The oldest nodes, as in a graph of the last minutes, or any others. */
  const remove = (count: number) => {
    const operations: GraphBatchOperation[] = []
    const from = next() < 0.5 ? 0 : below(nodes.length - count)
    const gone = new Set(nodes.splice(from, count).map(({ id }) => id))
    for (const id of gone) operations.push({ type: 'remove-node', id })
    const kept = edges.filter(
      ({ source, target }) => !gone.has(source) && !gone.has(target)
    )
    if (next() < 0.5) {
      const [edge] = kept.splice(below(kept.length), 1)
      operations.push({ type: 'remove-edge', id: edge.id })
    }
    edges.splice(0, edges.length, ...kept)
    engine.store.applyBatch(operations)
  }
  /** Some edges end at a new node, some lie beside another edge. */
  const add = (count: number) => {
    const operations: GraphBatchOperation[] = []
    for (let i = 0; i < count; i++) {
      const node = newNode(nextNode++)
      nodes.push(node)
      operations.push({ type: 'add-node', node })
      const { source, target } = pick(edges)
      for (const ends of [
        { source: node.id },
        ...(next() < 0.4 ? [{ source, target }] : [])
      ]) {
        const edge = { ...newEdge(nextEdge++), ...ends }
        edges.push(edge)
        operations.push({ type: 'add-edge', edge })
      }
    }
    engine.store.applyBatch(operations)
  }

  let fading: FrameRequestCallback | undefined
  window.requestAnimationFrame = (callback) => {
    fading = callback
    return 1
  }
  window.cancelAnimationFrame = () => (fading = undefined)
  const fadeUntil = (end: number) => {
    for (const time of [0, 50, 100, 150]) {
      const step = fading
      if (time > end || !step) return
      fading = undefined
      step(time)
    }
  }

  // Reading pixels makes Chrome change to another rasterizer in the middle.
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string
  ) {
    return getContext.call(this, type, { willReadFrequently: true })
  } as typeof getContext

  const host = document.querySelector<HTMLElement>('#graph')!
  const flag: CanvasNodeVisual = {
    body: () => ({}),
    hitTest: () => false,
    bounds: () => ({ minX: 0, minY: -70, maxX: 60, maxY: 0 }),
    draw(context, { node, snapshot }) {
      context.fillStyle =
        depends && snapshot.interaction.hoveredNodeId !== null
          ? '#dc2626'
          : node.style.fill
      context.fillRect(20, -65, 35, 20)
      context.fillRect(20, -65, 4, 65)
    }
  }
  const renderer = new CanvasGraphRenderer({
    pixelRatio: () => pixelRatio,
    ...(own && {
      visuals: {
        node: ({ id }) => (Number(id.slice(1)) % 3 ? undefined : flag)
      }
    })
  })
  let latest: RenderSnapshot | undefined
  const render = renderer.render.bind(renderer)
  renderer.render = (snapshot, frame) => {
    latest = snapshot as RenderSnapshot
    render(snapshot, frame)
  }
  let scheduled: (() => void) | undefined
  const engine = createGraphEngine({
    graph: { directed: true, nodes, edges },
    renderer,
    raiseActiveItems: raise,
    renderScheduler: {
      schedule(callback) {
        scheduled = callback
        return 1
      },
      cancel() {
        scheduled = undefined
      }
    },
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom: 0.6,
      minZoom: 0.1,
      maxZoom: 8
    },
    interactionStyles: {
      hover: { node: { radius: 26 }, label: { fontSize: 18 } }
    }
  })
  if (measured) renderer.addLayer({ id: 'page', type: 'html', mount: () => {} })
  engine.mount(host)
  const flush = () => {
    while (scheduled) {
      const run = scheduled
      scheduled = undefined
      run()
    }
  }
  flush()
  const canvas = host.querySelector('canvas')!
  const context = canvas.getContext('2d')!
  const read = () => context.getImageData(0, 0, canvas.width, canvas.height)

  // A partial paint clips to several tiles before it clears them, or copies them.
  let clips = 0
  let tiles = 0
  const clearRect = context.clearRect.bind(context)
  context.clearRect = (...box) => {
    tiles = clips
    clearRect(...box)
  }
  const rect = context.rect.bind(context)
  context.rect = (...box) => {
    clips++
    rect(...box)
  }
  const drawImage = context.drawImage.bind(context) as (
    ...values: unknown[]
  ) => void
  context.drawImage = (...values: unknown[]) => {
    // Position and size in both canvases.
    if (values.length === 9) tiles++
    drawImage(...values)
  }

  const result = { steps: 50, partial: 0, wrong: 0 }
  for (let step = 0; step < result.steps; step++) {
    let node = pick(nodes)
    const action = next()
    if (action < 0.35) engine.updateNodePosition(node.id, place())
    // Once so many that the next steps start from a new base.
    if (grow && next() < 0.8) add(step === 20 ? 220 : 1 + below(3))
    if (shrink && next() < 0.8) remove(step === 30 ? 130 : 1 + below(3))
    if (!nodes.includes(node)) node = pick(nodes)
    if (measured && action < 0.6)
      engine.updateNodeMeasurements([
        { id: node.id, width: 20 + below(90), height: 10 + below(60) }
      ])
    if (action > 0.9)
      engine.setViewport({
        ...engine.getViewport(),
        zoom: 0.4 + next(),
        center: { x: below(400) - 200, y: below(300) - 150 }
      })
    engine.setInteractionState({
      hoveredNodeId: next() < 0.6 ? pick(nodes).id : null,
      hoveredEdgeId: next() < 0.3 && !loose ? pick(edges).id : null,
      selectedNodeIds: next() < 0.2 ? [pick(nodes).id, node.id] : []
    })
    clips = tiles = 0
    flush()
    if (tiles > 0) result.partial++
    else if (!depends) continue
    if (fade && next() < 0.5) {
      fadeUntil(pick([-1, 0, 50, 100]))
      continue
    }
    fadeUntil(150)
    const actual = read()
    // As after a loaded image, but without a request for another frame.
    ;(renderer as unknown as { repaintAll: boolean }).repaintAll = true
    render(latest!)
    fadeUntil(150)
    const expected = read()
    let wrong = 0
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++) {
        const at = (y * canvas.width + x) * 4
        if (
          [0, 1, 2].some(
            (channel) =>
              Math.abs(
                actual.data[at + channel] - expected.data[at + channel]
              ) >= 40
          ) &&
          (!hasNear(actual, expected, x, y) || !hasNear(expected, actual, x, y))
        )
          wrong++
      }
    result.wrong = Math.max(result.wrong, wrong)
  }
  engine.destroy()
  return result
}

declare global {
  interface Window {
    partialPaint: (options: Options) => Promise<PartialPaintResult>
  }
}
window.partialPaint = run
