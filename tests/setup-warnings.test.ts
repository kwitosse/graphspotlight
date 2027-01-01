// @vitest-environment happy-dom
import type { RawNode } from '@graphspotlight/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('setup warnings', () => {
  let warn: ReturnType<typeof vi.spyOn>
  let GraphEngine: typeof import('@graphspotlight/engine').GraphEngine

  // Every message appears once per page, so each test needs a fresh page.
  beforeEach(async () => {
    vi.resetModules()
    ;({ GraphEngine } = await import('@graphspotlight/engine'))
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  /** The texts load on demand. */
  const messages = async () => {
    await vi.dynamicImportSettled()
    return warn.mock.calls.map(([message]) => String(message))
  }

  it('names fields that have no effect, once each', async () => {
    const graph = {
      nodes: [
        { id: 'a', fill: 'red', x: 1, y: 2 },
        { id: 'b', fill: 'blue' }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b', width: 3 }]
    }
    const engine = new GraphEngine({ graph })
    engine.loadGraph(graph)
    expect(await messages()).toEqual([
      expect.stringMatching(/"x" of a node.*position: \{ x, y \}/),
      expect.stringMatching(/"fill" of a node.*styleRules/),
      expect.stringMatching(/"width" of an edge/)
    ])
    engine.destroy()
  })

  it('names a color or a size that cannot be meant', async () => {
    const nodes = [
      { id: 'a', color: 7 },
      { id: 'b', size: '12' },
      { id: 'c', color: 'red', size: 48_000 }
    ]
    const engine = new GraphEngine({
      graph: { nodes: nodes as unknown as RawNode[] }
    })
    expect(await messages()).toEqual([
      expect.stringContaining('"color" of a node'),
      expect.stringContaining('"size" of a node'),
      expect.stringMatching(/48000 units wide/)
    ])
    engine.destroy()
  })

  it('stays silent for known fields and for app data', async () => {
    const engine = new GraphEngine({
      graph: {
        nodes: [
          { id: 'a', label: 'A', data: { color: 'red', size: 4 } },
          { id: 'c', type: 'service', color: 'red', size: 40 },
          { id: 'b', position: { x: 0, y: 0 }, attributes: {} }
        ],
        edges: [{ source: 'a', target: 'b', directed: true, color: 'red' }]
      }
    })
    expect(await messages()).toEqual([])
    engine.destroy()
  })

  const host = (width: number, height: number) => {
    const element = document.createElement('div')
    const size = { width, height }
    Object.defineProperties(element, {
      clientWidth: { get: () => size.width },
      clientHeight: { get: () => size.height }
    })
    return { element, size }
  }

  it('says that the element has no height', async () => {
    const engine = new GraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    engine.mount(host(300, 0).element)
    expect(await messages()).toEqual([])
    vi.advanceTimersByTime(2000)
    expect(await messages()).toEqual([expect.stringContaining('0 pixels high')])
    engine.destroy()
  })

  it('stays silent for hidden, late and removed elements', async () => {
    const mount = (element: HTMLElement) => {
      const engine = new GraphEngine({ graph: { nodes: [{ id: 'a' }] } })
      engine.mount(element)
      return engine
    }
    const hidden = mount(host(0, 0).element)
    const late = host(300, 0)
    const lateEngine = mount(late.element)
    mount(host(300, 0).element).destroy()
    late.size.height = 200
    vi.advanceTimersByTime(2000)
    expect(await messages()).toEqual([])
    hidden.destroy()
    lateEngine.destroy()
  })
})
