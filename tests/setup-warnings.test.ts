// @vitest-environment happy-dom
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
  const messages = () => warn.mock.calls.map(([message]) => String(message))

  it('names fields that have no effect, once each', async () => {
    const graph = {
      nodes: [
        { id: 'a', color: 'red', x: 1, y: 2 },
        { id: 'b', color: 'blue' }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b', width: 3 }]
    }
    const engine = new GraphEngine({ graph })
    engine.loadGraph(graph)
    // The texts load on demand.
    await vi.dynamicImportSettled()
    expect(messages()).toEqual([
      expect.stringMatching(/"x" of a node.*position: \{ x, y \}/),
      expect.stringMatching(/"color" of a node.*styleRules/),
      expect.stringMatching(/"width" of an edge/)
    ])
    engine.destroy()
  })

  it('stays silent for known fields and for app data', async () => {
    const engine = new GraphEngine({
      graph: {
        nodes: [
          { id: 'a', label: 'A', data: { color: 'red', size: 4 } },
          { id: 'b', position: { x: 0, y: 0 }, attributes: {} }
        ],
        edges: [{ source: 'a', target: 'b', directed: true }]
      }
    })
    await vi.dynamicImportSettled()
    expect(messages()).toEqual([])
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
    expect(messages()).toEqual([])
    await vi.dynamicImportSettled()
    vi.advanceTimersByTime(2000)
    expect(messages()).toEqual([expect.stringContaining('0 pixels high')])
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
    await vi.dynamicImportSettled()
    vi.advanceTimersByTime(2000)
    expect(messages()).toEqual([])
    hidden.destroy()
    lateEngine.destroy()
  })
})
