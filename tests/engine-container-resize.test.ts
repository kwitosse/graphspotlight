import { describe, expect, it, vi } from 'vitest'

import {
  createGraphEngine,
  type GraphEngineRenderer,
  type ViewportSize
} from '@graphspotlight/engine'

/**
 * A container whose height follows CSS flow: `max(minHeight, canvas + other)`
 * where `other` is in-flow content next to the canvas (ADR 0073, #367).
 */
function flowContainer(options: {
  minHeight: number
  other: number
  fixedHeight?: number
}): {
  container: HTMLElement
  renderer: GraphEngineRenderer
  canvasHeight(): number
} {
  let canvasHeight = 0
  const height = () =>
    options.fixedHeight ??
    Math.max(options.minHeight, canvasHeight + options.other)
  const container = {
    nodeType: 1,
    clientWidth: 640,
    get clientHeight() {
      return height()
    },
    getBoundingClientRect: () => ({ width: 640, height: height() })
  } as HTMLElement
  const renderer: GraphEngineRenderer = {
    mount: vi.fn(),
    unmount: vi.fn(),
    destroy: vi.fn(),
    resize: vi.fn((size: ViewportSize) => {
      canvasHeight = size.height
    }),
    render: vi.fn(),
    pick: vi.fn(() => null)
  }
  return { container, renderer, canvasHeight: () => canvasHeight }
}

function mountWithObserver(
  container: HTMLElement,
  renderer: GraphEngineRenderer
): (size: ViewportSize) => void {
  let notify: ((size: ViewportSize) => void) | undefined
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a' }] },
    renderer,
    renderScheduler: { schedule: () => 1, cancel: () => undefined },
    resizeObserverFactory: (callback) => {
      notify = callback
      return { observe: () => undefined, disconnect: () => undefined }
    }
  })
  engine.mount(container)
  return (size) => notify?.(size)
}

describe('engine container resize', () => {
  it('does not grow a min-height container that also holds in-flow content', () => {
    // An embedded editor (22 px) sits in flow next to the canvas.
    const grown = flowContainer({ minHeight: 560, other: 22 })
    const notify = mountWithObserver(grown.container, grown.renderer)
    notify({ width: 640, height: grown.container.clientHeight })
    const settled = grown.container.clientHeight

    for (let frame = 0; frame < 10; frame += 1) {
      notify({ width: 640, height: grown.container.clientHeight })
    }
    expect(grown.container.clientHeight).toBe(settled)
    expect(settled).toBeLessThanOrEqual(560 + 22)
    expect(grown.canvasHeight()).toBe(settled - 22)
  })

  it('fills a container that is larger than the canvas and has no other content', () => {
    const { container, renderer, canvasHeight } = flowContainer({
      minHeight: 700,
      other: 0
    })
    const observe = mountWithObserver(container, renderer)
    observe({ width: 640, height: 700 })
    expect(canvasHeight()).toBe(700)
    expect(container.clientHeight).toBe(700)
  })

  it('keeps a definite-height container size unchanged', () => {
    const { container, renderer, canvasHeight } = flowContainer({
      minHeight: 0,
      other: 22,
      fixedHeight: 400
    })
    const observe = mountWithObserver(container, renderer)
    observe({ width: 640, height: 400 })
    expect(canvasHeight()).toBe(400)
    expect(renderer.resize).toHaveBeenLastCalledWith({
      width: 640,
      height: 400
    })
  })
})
