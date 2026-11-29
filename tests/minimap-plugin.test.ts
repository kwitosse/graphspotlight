import { describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  installGraphExtension,
  type GraphEngineRenderer
} from '@graphspotlight/engine'
import { createMinimapPlugin } from '@graphspotlight/layer-minimap'
import { createViewport } from '@graphspotlight/renderer'
import { CanvasLayerRuntime } from '../packages/renderer/src/layers.js'

class Element extends EventTarget {
  style: Record<string, string> = { position: '' }
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  children: Element[] = []
  parent: Element | null = null
  textContent = ''
  id = ''
  width = 200
  height = 140
  clientWidth = 600
  clientHeight = 400
  private captures = new Set<number>()
  readonly context = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn()
  }
  constructor(
    readonly tagName: string,
    readonly ownerDocument: DocumentMock
  ) {
    super()
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  append(...children: Element[]) {
    for (const child of children) {
      this.children.push(child)
      child.parent = this
    }
  }
  appendChild(child: Element) {
    this.append(child)
  }
  remove() {
    if (this.parent !== null)
      this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = null
  }
  getContext() {
    return this.context
  }
  focus() {
    this.ownerDocument.activeElement = this
  }
  setPointerCapture(id: number) {
    this.captures.add(id)
  }
  releasePointerCapture(id: number) {
    this.captures.delete(id)
  }
  hasPointerCapture(id: number) {
    return this.captures.has(id)
  }
  getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      width: Number.parseFloat(this.style.width) || 200,
      height: Number.parseFloat(this.style.height) || 140
    }
  }
}
class DocumentMock {
  activeElement: Element | null = null
  defaultView = {
    devicePixelRatio: 1,
    getComputedStyle: () => ({ position: 'relative' })
  }
  createElement(name: string) {
    return new Element(name, this)
  }
}
function all(root: Element): Element[] {
  return [root, ...root.children.flatMap(all)]
}
function dispatch(
  target: Element,
  type: string,
  properties: Record<string, unknown> = {}
) {
  const event = new Event(type, { cancelable: true })
  Object.assign(event, properties)
  target.dispatchEvent(event)
  return event
}
function setup(external = false) {
  const document = new DocumentMock(),
    host = document.createElement('div')
  const runtime = new CanvasLayerRuntime(vi.fn())
  const externalContainer = external
    ? document.createElement('aside')
    : undefined
  const preserved = document.createElement('span')
  externalContainer?.append(preserved)
  const renderer: GraphEngineRenderer = {
    mount(container) {
      runtime.mount(container)
    },
    unmount() {
      runtime.unmount()
    },
    destroy() {
      runtime.destroy()
    },
    resize: vi.fn(),
    render(snapshot) {
      runtime.drawHtml(snapshot)
    },
    pick: () => null
  }
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -100, y: 0 } },
        { id: 'b', position: { x: 100, y: 0 } }
      ],
      edges: [{ source: 'a', target: 'b' }]
    },
    renderer,
    viewport: createViewport({
      width: 600,
      height: 400,
      zoom: 10,
      maxZoom: 20
    }),
    resizeObserverFactory: null,
    renderScheduler: { schedule: () => 1, cancel: () => {} }
  })
  const plugin = createMinimapPlugin({
    renderer: { addLayer: (layer) => runtime.add(layer) },
    label: 'Dependency overview',
    container: externalContainer as unknown as HTMLElement | undefined
  })
  const handle = installGraphExtension(engine, plugin)
  engine.mount(host as unknown as HTMLElement)
  engine.render()
  const canvas = () =>
    all(externalContainer ?? host).find(
      (element) => element.tagName === 'canvas'
    )!
  return { engine, handle, host, canvas, runtime, externalContainer, preserved }
}
describe('scoped minimap plugin', () => {
  it('cleans unmount/remount sessions and records the HTML export omission', () => {
    const { engine, handle, canvas, runtime } = setup(),
      first = canvas()
    expect(runtime.omittedLayerIds()).toEqual(['graphora-minimap:surface'])
    engine.unmount()
    expect(runtime.omittedLayerIds()).toEqual([])
    const center = engine.getViewport().center
    dispatch(first, 'keydown', { key: 'ArrowRight' })
    expect(engine.getViewport().center).toEqual(center)
    const host = first.ownerDocument.createElement('div')
    engine.mount(host as unknown as HTMLElement)
    engine.render()
    expect(
      all(host).filter((element) => element.tagName === 'canvas')
    ).toHaveLength(1)
    handle.dispose()
    engine.destroy()
  })
  it('removes only its own panel from an application-owned external container', () => {
    const { engine, handle, canvas, externalContainer, preserved } = setup(true)
    expect(canvas().attributes.get('aria-describedby')).toMatch(
      /graphora-minimap-instructions-/
    )
    expect(externalContainer!.children).toHaveLength(2)
    handle.disable()
    expect(externalContainer!.children).toEqual([preserved])
    handle.enable()
    engine.render()
    expect(externalContainer!.children).toHaveLength(2)
    engine.destroy()
    expect(externalContainer!.children).toEqual([preserved])
  })
  it('draws visible snapshots and responds to keyboard, pointer navigation and resize', () => {
    const { engine, handle, host, canvas } = setup(),
      surface = canvas()
    expect(surface.context.arc).toHaveBeenCalledTimes(4) // initial mount + current update
    expect(surface.dataset.nodeCount).toBe('2')
    expect(surface.attributes.get('aria-label')).toBe(
      'Dependency overview navigation'
    )
    const version = engine.snapshot().version
    dispatch(surface, 'keydown', { key: 'ArrowRight', shiftKey: false })
    expect(engine.getViewport().center.x).toBe(6)
    engine.render()
    dispatch(surface, 'pointerdown', {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 185,
      clientY: 70
    })
    expect(engine.getViewport().center.x).toBeGreaterThan(50)
    dispatch(surface, 'pointermove', {
      pointerId: 1,
      clientX: 190,
      clientY: 70
    })
    dispatch(surface, 'pointerup', { pointerId: 1 })
    expect(surface.hasPointerCapture(1)).toBe(false)
    engine.resize({ width: 320, height: 240 })
    engine.render()
    expect(surface.width).toBe(200)
    expect(engine.snapshot().version).toBe(version)
    handle.dispose()
    expect(all(host).some((element) => element.tagName === 'canvas')).toBe(
      false
    )
    engine.destroy()
  })
  it('cleans listeners/capture across disable-enable and engine destruction', () => {
    const { engine, handle, host, canvas } = setup(),
      first = canvas()
    dispatch(first, 'pointerdown', {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 180,
      clientY: 70
    })
    handle.disable()
    const center = engine.getViewport().center
    expect(first.hasPointerCapture(1)).toBe(false)
    dispatch(first, 'keydown', { key: 'ArrowRight' })
    dispatch(first, 'pointermove', { pointerId: 1, clientX: 190, clientY: 70 })
    expect(engine.getViewport().center).toEqual(center)
    expect(all(host).some((element) => element.tagName === 'canvas')).toBe(
      false
    )
    handle.enable()
    engine.render()
    expect(canvas()).not.toBe(first)
    engine.destroy()
    expect(handle.disposed).toBe(true)
    expect(all(host).some((element) => element.tagName === 'canvas')).toBe(
      false
    )
  })
  it('tracks filter/group changes and leaves empty navigation inactive', () => {
    const { engine, handle, canvas } = setup()
    engine.setViewGroups({
      groups: [{ id: 'team', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['team']
    })
    engine.render()
    expect(canvas().dataset.nodeCount).toBe('1')
    engine.setViewFilters([
      { id: 'hide', kind: 'node-filter', predicate: () => false }
    ])
    engine.render()
    expect(canvas().dataset.nodeCount).toBe('0')
    expect(canvas().attributes.get('aria-disabled')).toBe('true')
    const viewport = engine.getViewport()
    dispatch(canvas(), 'keydown', { key: 'ArrowRight' })
    dispatch(canvas(), 'pointerdown', {
      pointerId: 2,
      button: 0,
      isPrimary: true,
      clientX: 100,
      clientY: 70
    })
    expect(engine.getViewport()).toBe(viewport)
    handle.dispose()
    engine.destroy()
  })
})
