import { describe, expect, it, vi } from 'vitest'
import * as React from 'react'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createHtmlNodeLayer,
  createViewport,
  type RenderSnapshot,
  type GraphLayerMountContext,
  type HtmlNodeCardContext
} from '@graphspotlight/renderer'
import { createReactHtmlNodeLayer } from '@graphspotlight/react'

class Element {
  style: Record<string, string> = {}
  attributes = new Map<string, string>()
  children: Element[] = []
  parent: Element | null = null
  tabIndex = 0
  offsetWidth = 120
  offsetHeight = 60
  textContent = ''
  constructor(readonly ownerDocument: Document) {}
  setAttribute(key: string, value: string) {
    this.attributes.set(key, value)
  }
  append(child: Element) {
    child.parent = this
    this.children.push(child)
  }
  remove() {
    if (this.parent)
      this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = null
  }
  contains(child: unknown): boolean {
    return child === this || this.children.some((item) => item.contains(child))
  }
  focus() {
    this.ownerDocument.activeElement = this
  }
}
class Document {
  defaultView?: {
    MutationObserver: new (notify: () => void) => {
      observe(): void
      disconnect(): void
    }
  }
  activeElement: Element | null = null
  createElement() {
    return new Element(this)
  }
}
function fixture() {
  let snapshot: RenderSnapshot | undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'API', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 10000, y: 0 } }
      ]
    },
    viewport: createViewport({ width: 400, height: 300 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render(frame) {
        snapshot = frame
      },
      pick: () => null
    }
  })
  const document = new Document(),
    root = document.createElement()
  const cleanups: Array<() => void> = []
  const scope = (): GraphLayerMountContext => {
    engine.render()
    return {
      snapshot: snapshot!,
      viewport: snapshot!.viewport,
      signal: new AbortController().signal,
      onCleanup: (cleanup) => cleanups.push(cleanup),
      worldToScreen: (point) => point,
      screenToWorld: (point) => point,
      invalidate() {}
    }
  }
  return { engine, document, root, scope, cleanups }
}

describe('measured HTML node layer', () => {
  it('stacks active cards using the presentation order without remounting', () => {
    const { engine, root, scope } = fixture()
    engine.loadGraph({
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 60, y: 0 } }
      ]
    })
    const element = root as unknown as HTMLElement
    const mountCard = vi.fn()
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard,
      resizeObserver: null
    })
    layer.mount(element, scope())
    const [a, b] = root.children
    expect([a.style.zIndex, b.style.zIndex]).toEqual(['0', '1'])
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    layer.update!(element, scope())
    expect([a.style.zIndex, b.style.zIndex]).toEqual(['0', '1'])
    engine.setRaiseActiveItems(true)
    layer.update!(element, scope())
    expect([a.style.zIndex, b.style.zIndex]).toEqual(['1', '0'])
    engine.setInteractionState({ selectedNodeIds: ['a'], draggingNodeId: 'b' })
    layer.update!(element, scope())
    expect([a.style.zIndex, b.style.zIndex]).toEqual(['0', '1'])
    expect(root.children).toEqual([a, b])
    expect(mountCard).toHaveBeenCalledTimes(2)
    layer.dispose!()
    engine.destroy()
  })

  it('writes all cards before it reads the first size', () => {
    const { engine, document, root, scope } = fixture()
    engine.loadGraph({
      nodes: [0, 60, 120].map((x) => ({ id: `n${x}`, position: { x, y: 0 } }))
    })
    const steps: string[] = []
    document.createElement = () => {
      const element = new Element(document)
      Object.defineProperty(element, 'offsetWidth', {
        get() {
          steps.push('read')
          return 120
        }
      })
      return element
    }
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard: () => {
        steps.push('write')
        return { update: () => void steps.push('write') }
      },
      resizeObserver: null
    })
    const element = root as unknown as HTMLElement
    layer.mount(element, scope())
    layer.update!(element, scope())
    expect(engine.getNodeMeasurements()).toHaveLength(3)
    const changes = steps.filter((step, i) => step !== steps[i - 1])
    expect(changes).toEqual(['write', 'read', 'write', 'read'])
    layer.dispose!()
    engine.destroy()
  })

  it('retains important cards and owned measurements across motion reduction', () => {
    const { engine, root, scope } = fixture()
    engine.setDisplayDetail({ mode: 'auto' })
    const mountCard = vi.fn()
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard,
      resizeObserver: null
    })
    layer.mount(root as unknown as HTMLElement, scope())
    const measurements = engine.getNodeMeasurements()
    const geometry = engine.createLayoutGeometry()
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedNodeId: 'a'
    })
    const release = engine.acquireMotion('test')
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(1)
    expect(mountCard).toHaveBeenCalledOnce()
    engine.setInteractionState({
      ...engine.getInteractionState(),
      focusedNodeId: null
    })
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(0)
    expect(engine.getNodeMeasurements()).toEqual(measurements)
    expect(engine.createLayoutGeometry().metricsRevision).toBe(
      geometry.metricsRevision
    )
    release()
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(1)
    expect(engine.createLayoutGeometry().metricsRevision).toBe(
      geometry.metricsRevision
    )
    layer.dispose!()
    engine.destroy()
  })
  it('measures a newly committed hidden card when its resize observer stays silent', () => {
    const { engine, document, root, scope } = fixture()
    engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 90 }])
    let notify = () => {}
    const disconnect = vi.fn()
    document.defaultView = {
      MutationObserver: class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect = disconnect
      }
    }

    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard(content) {
        const element = content as unknown as Element
        element.offsetWidth = 0
        element.offsetHeight = 0
      },
      resizeObserver: () => ({ observe() {}, disconnect() {} })
    })
    layer.mount(root as unknown as HTMLElement, scope())
    const shell = root.children[0]
    const content = shell.children[0]
    expect(shell.style.visibility).toBe('hidden')
    content.offsetWidth = 120
    content.offsetHeight = 60
    notify()
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 60 }
    ])
    expect(disconnect).toHaveBeenCalledOnce()
    layer.update!(root as unknown as HTMLElement, scope())
    expect(shell.style.visibility).toBe('visible')
    layer.dispose!()
    notify()
    expect(engine.getNodeMeasurements()).toEqual([])
    engine.destroy()
  })

  it('does not replace retained measurements with an empty React shell and reveals equal-size committed content', () => {
    const { engine, root, scope } = fixture()
    engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 60 }])
    let notify = () => {}
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard(content) {
        const element = content as unknown as Element
        element.offsetWidth = 0
        element.offsetHeight = 0
      },
      resizeObserver: (callback) => {
        notify = callback
        return { observe() {}, disconnect() {} }
      }
    })
    layer.mount(root as unknown as HTMLElement, scope())
    expect(engine.getNodeMeasurements()[0]).toMatchObject({
      width: 120,
      height: 60
    })
    const shell = root.children[0],
      content = shell.children[0]
    expect(shell.style.visibility).toBe('hidden')
    content.offsetWidth = 120
    content.offsetHeight = 60
    notify()
    expect(shell.style.visibility).toBe('visible')
    expect(engine.getNodeMeasurements()[0]).toMatchObject({
      width: 120,
      height: 60
    })
    layer.dispose!()
    engine.destroy()
  })
  it('bounds mounted DOM, prioritizes important items at low zoom and never treats null IDs as focus', () => {
    const { engine, root, scope } = fixture()
    engine.loadGraph({
      nodes: [
        { id: 'null', position: { x: 0, y: 0 } },
        { id: 'c', position: { x: 10, y: 0 } }
      ]
    })
    engine.setViewport({ zoom: 0.25 })
    const layer = createHtmlNodeLayer({
      measurements: engine,
      minZoom: 1,
      maxMounted: 1,
      mountCard() {},
      resizeObserver: () => null
    })
    layer.mount(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(0)
    engine.setInteractionState({ selectedNodeIds: ['c'] })
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(1)
    expect(root.children[0].attributes.get('data-graphora-html-node')).toBe('c')
    engine.setDisplayDetail({ mode: 'structure-only' })
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(0)
    expect(engine.getNodeMeasurements()).toHaveLength(1)
    layer.dispose!()
    engine.destroy()
  })
  it('measures local offsets, preserves DOM across camera changes, virtualizes and clears owned metrics', () => {
    const { engine, root, scope } = fixture()
    const observers: Array<{
      callback: () => void
      disconnect: ReturnType<typeof vi.fn>
    }> = []
    const mount = vi.fn(() => ({ update: vi.fn(), dispose: vi.fn() }))
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard: mount,
      resizeObserver: (callback) => {
        const observer = { callback, disconnect: vi.fn(), observe() {} }
        observers.push(observer)
        return observer
      }
    })
    layer.mount(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(1)
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 60 }
    ])
    layer.update!(root as unknown as HTMLElement, scope())
    const shell = root.children[0]
    expect(shell.style.visibility).toBe('visible')
    engine.setViewport({ zoom: 2 })
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children[0]).toBe(shell)
    expect(engine.getNodeMeasurements()[0]).toMatchObject({
      width: 120,
      height: 60
    })
    shell.offsetWidth = 180
    observers.at(-1)!.callback()
    expect(engine.getNodeMeasurements()[0].width).toBe(180)
    engine.setViewport({ center: { x: 10000, y: 0 } })
    layer.update!(root as unknown as HTMLElement, scope())
    expect(root.children).toHaveLength(1)
    expect(root.children[0].attributes.get('data-graphora-html-node')).toBe('b')
    expect(engine.getNodeMeasurements()).toHaveLength(2)
    observers[0].callback()
    expect(
      engine
        .getNodeMeasurements()
        .find((measurement) => measurement.id === 'a')!.width
    ).toBe(180)
    layer.dispose!()
    expect(root.children).toHaveLength(0)
    expect(engine.getNodeMeasurements()).toHaveLength(0)
    expect(
      observers.every((observer) => observer.disconnect.mock.calls.length > 0)
    ).toBe(true)
    engine.destroy()
  })

  it('rejects old observer/source epochs and guards asynchronous content after reused IDs', () => {
    const { engine, root, scope } = fixture()
    const callbacks: Array<() => void> = []
    let original: HtmlNodeCardContext | undefined
    let latest: HtmlNodeCardContext | undefined
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard: (_root, context) => {
        original = context
        return {
          update(next) {
            latest = next
          }
        }
      },
      resizeObserver: (callback) => {
        callbacks.push(callback)
        return { observe() {}, disconnect() {} }
      }
    })
    layer.mount(root as unknown as HTMLElement, scope())
    const old = callbacks[0]
    engine.loadGraph({
      nodes: [{ id: 'a', label: 'Replacement', position: { x: 0, y: 0 } }]
    })
    layer.update!(root as unknown as HTMLElement, scope())
    expect(original!.signal.aborted).toBe(true)
    expect(original!.isCurrent()).toBe(false)
    expect(latest!.isCurrent()).toBe(true)
    root.children[0].offsetWidth = 999
    old()
    expect(engine.getNodeMeasurements()[0].width).toBe(120)
    root.children[0].offsetWidth = 150
    callbacks.at(-1)!()
    expect(engine.getNodeMeasurements()[0].width).toBe(150)
    layer.dispose!()
    engine.destroy()
  })

  it('protects app and successor measurements even when their dimensions are equal', () => {
    const { engine, root, scope } = fixture()
    const callbacks: Array<() => void> = []
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard() {},
      resizeObserver: (callback) => {
        callbacks.push(callback)
        return { observe() {}, disconnect() {} }
      }
    })
    layer.mount(root as unknown as HTMLElement, scope())
    engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 60 }])
    root.children[0].offsetWidth = 200
    callbacks[0]()
    expect(engine.getNodeMeasurements()[0].width).toBe(120)
    layer.dispose!()
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 60 }
    ])
    const next = createHtmlNodeLayer({
      measurements: engine,
      mountCard() {},
      resizeObserver: () => null
    })
    next.mount(root as unknown as HTMLElement, scope())
    expect(engine.getNodeMeasurements()[0].width).toBe(120)
    next.dispose!()
    expect(engine.getNodeMeasurements()).toHaveLength(0)
    engine.destroy()
  })

  it('moves DOM focus to the named layer when a filtered card disappears, without reviving stale reports', () => {
    const { engine, root, scope, document } = fixture()
    const callbacks: Array<() => void> = []
    const layer = createHtmlNodeLayer({
      measurements: engine,
      mountCard() {},
      resizeObserver: (callback) => {
        callbacks.push(callback)
        return { observe() {}, disconnect() {} }
      }
    })
    layer.mount(root as unknown as HTMLElement, scope())
    document.activeElement = root.children[0].children[0]
    engine.setViewFilters([
      { id: 'none', kind: 'node-filter', predicate: () => false }
    ])
    layer.update!(root as unknown as HTMLElement, scope())
    expect(document.activeElement).toBe(root)
    expect(root.children).toHaveLength(0)
    callbacks[0]()
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 60 }
    ])
    layer.dispose!()
    engine.destroy()
  })

  it('skips React card updates only for equal keys within the same content epoch', () => {
    const { engine, root, scope } = fixture()
    const render = vi.fn()
    const unmount = vi.fn()
    const renderCard = vi.fn((context) =>
      React.createElement('span', null, context.node.label)
    )
    let display = 'normal'
    const layer = createReactHtmlNodeLayer({
      measurements: engine,
      createRoot: () => ({ render, unmount }),
      getCardRenderKey: () => display,
      renderCard
    })
    const host = root as unknown as HTMLElement
    layer.mount(host, scope())
    layer.update!(host, scope())
    expect(render).toHaveBeenCalledTimes(1)
    display = 'expanded'
    layer.update!(host, scope())
    expect(render).toHaveBeenCalledTimes(2)

    // A replacement signal still reaches the React tree when the key matches.
    const oldSignal = renderCard.mock.calls[1][0].signal
    engine.store.updateNodeData('a', { changed: true })
    layer.update!(host, scope())
    expect(oldSignal.aborted).toBe(true)
    expect(renderCard.mock.calls[2][0].signal.aborted).toBe(false)
    expect(render).toHaveBeenCalledTimes(3)
    layer.dispose!()
    expect(unmount).toHaveBeenCalledOnce()
    engine.destroy()
  })

  it('reuses observed card offsets without skipping resize or owner checks', () => {
    const { engine, root, scope } = fixture()
    let resize = () => {}
    const layer = createReactHtmlNodeLayer({
      measurements: engine,
      createRoot: () => ({ render() {}, unmount() {} }),
      getCardRenderKey: () => 'same',
      renderCard: () => null,
      resizeObserver(callback) {
        resize = callback
        return { observe() {}, disconnect() {} }
      }
    })
    const host = root as unknown as HTMLElement
    layer.mount(host, scope())
    const shell = root.children[0]
    let offsetHeight = 60
    const readHeight = vi.fn(() => offsetHeight)
    Object.defineProperty(shell, 'offsetHeight', { get: readHeight })

    layer.update!(host, scope())
    expect(readHeight).not.toHaveBeenCalled()
    offsetHeight = 90
    resize()
    expect(readHeight).toHaveBeenCalledOnce()
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 90 }
    ])

    const replacement = {}
    expect(
      engine.updateNodeMeasurements([{ id: 'a', width: 120, height: 90 }], {
        owner: replacement,
        claim: true
      })
    ).toBe(true)
    readHeight.mockClear()
    layer.update!(host, scope())
    expect(readHeight).not.toHaveBeenCalled()
    expect(shell.style.visibility).toBe('hidden')
    layer.dispose!()
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 90 }
    ])
    engine.destroy()
  })

  it('reads changed card dimensions when no resize observer exists', () => {
    const { engine, root, scope } = fixture()
    const layer = createReactHtmlNodeLayer({
      measurements: engine,
      createRoot: () => ({ render() {}, unmount() {} }),
      getCardRenderKey: () => 'same',
      renderCard: () => null,
      resizeObserver: () => null
    })
    const host = root as unknown as HTMLElement
    layer.mount(host, scope())
    root.children[0].offsetHeight = 94
    layer.update!(host, scope())
    expect(engine.getNodeMeasurements()).toEqual([
      { id: 'a', width: 120, height: 94 }
    ])
    layer.dispose!()
    engine.destroy()
  })

  it('rolls back partial card mounts and delegates React root cleanup exactly once', () => {
    const { engine, root, scope, cleanups } = fixture()
    const cleanup = vi.fn()
    const failed = createHtmlNodeLayer({
      measurements: engine,
      mountCard: (_element, context) => {
        context.onCleanup(cleanup)
        throw new Error('mount failed')
      }
    })
    expect(() => failed.mount(root as unknown as HTMLElement, scope())).toThrow(
      'HTML node card update failed'
    )
    cleanups.splice(0).forEach((stop) => stop())
    expect(cleanup).toHaveBeenCalledOnce()
    expect(root.children).toHaveLength(0)
    const render = vi.fn(),
      unmount = vi.fn()
    const react = createReactHtmlNodeLayer({
      measurements: engine,
      createRoot: () => ({ render, unmount }),
      renderCard: (context) =>
        React.createElement('span', null, context.node.label)
    })
    react.mount(root as unknown as HTMLElement, scope())
    react.update!(root as unknown as HTMLElement, scope())
    expect(render).toHaveBeenCalledTimes(2)
    react.dispose!()
    cleanups.splice(0).forEach((stop) => stop())
    expect(unmount).toHaveBeenCalledOnce()
    engine.destroy()
  })
})
