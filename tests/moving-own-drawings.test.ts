import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  freezeRenderSnapshot,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'

const NODES = 1_000

/** A renderer with one drawing of the app per node, after its first paint. */
function setup(visual: Partial<CanvasNodeVisual> = {}) {
  vi.useFakeTimers()
  const drawImage = vi.fn()
  const context = new Proxy({ drawImage } as Record<string, unknown>, {
    get: (target, key: string) => (target[key] ??= () => ({ width: 10 }))
  })
  const ownerDocument = {
    createElement: (): unknown => ({
      style: {},
      setAttribute() {},
      getContext: () => context,
      ownerDocument
    })
  }
  const draw = vi.fn()
  const visuals = {
    node: (): CanvasNodeVisual => ({
      bounds: () => ({ minX: -18, minY: -18, maxX: 18, maxY: 18 }),
      hitTest: () => false,
      ...visual,
      draw
    })
  }
  const renderer = new CanvasGraphRenderer({ visuals })
  const host = { ownerDocument, appendChild() {}, removeChild() {} }
  renderer.mount(host as unknown as HTMLElement)
  renderer.resize({ width: 300, height: 200 })
  const snapshot = freezeRenderSnapshot({
    viewport: createViewport({ width: 300, height: 200 }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes: Array.from({ length: NODES }, (_, index) => ({
      id: `n${index}`,
      key: `n${index}`,
      position: { x: (index % 40) - 20, y: 0 },
      radius: 20,
      size: { width: 40, height: 40 },
      attributes: {},
      needsLayout: false,
      style: DEFAULT_RENDER_THEME.node
    })),
    edges: [],
    labels: []
  })
  const pan = (x: number) => {
    const viewport = { ...snapshot.viewport, center: { x, y: 0 } }
    renderer.render(freezeRenderSnapshot({ ...snapshot, viewport }))
  }
  renderer.render(snapshot)
  expect(draw).toHaveBeenCalledTimes(NODES)
  draw.mockClear()
  return { renderer, visuals, drawImage, draw, pan }
}

describe('many own drawings while the camera moves', () => {
  beforeAll(loadLargeGraphTools)
  afterEach(() => vi.useRealTimers())

  it('move with the last picture and are drawn again at rest', () => {
    const { renderer, drawImage, draw, pan } = setup()
    const repaint = vi.fn(() => pan(20))
    renderer.setInvalidationHandler(repaint)
    pan(10)
    pan(20)
    // One copy, then one picture for each frame.
    expect(drawImage).toHaveBeenCalledTimes(3)
    expect(draw).not.toHaveBeenCalled()
    vi.advanceTimersByTime(100)
    expect(repaint).toHaveBeenCalledTimes(1)
    expect(draw).toHaveBeenCalledTimes(NODES)
    renderer.destroy()
  })

  it('show at once when the app replaces them', () => {
    const { renderer, visuals, drawImage, draw, pan } = setup()
    pan(10)
    renderer.setVisuals({ ...visuals })
    pan(20)
    expect(drawImage).toHaveBeenCalledTimes(2)
    expect(draw).toHaveBeenCalledTimes(NODES)
    renderer.destroy()
  })

  it('are drawn in every frame if they move by themselves', () => {
    const { renderer, drawImage, draw, pan } = setup({ animated: true })
    pan(10)
    expect(drawImage).not.toHaveBeenCalled()
    expect(draw).toHaveBeenCalledTimes(NODES)
    renderer.destroy()
  })
})
