import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport, type RenderSnapshot } from '@graphspotlight/renderer'
import {
  WebGLGraphRenderer,
  type WebGLGraphRendererOptions
} from '@graphspotlight/renderer-webgl'

/** Every method of a context, with only the results the renderer reads. */
function context(own: Record<string, unknown>) {
  return new Proxy(own, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : name === name.toUpperCase()
          ? 1
          : () => ({})
  })
}

class FakeElement extends EventTarget {
  readonly style: Record<string, string> = {}
  readonly children: FakeElement[] = []
  readonly text: string[] = []
  parentNode: FakeElement | null = null
  clears = 0
  lost = false
  private size = [300, 150]
  private readonly contexts = new Map<string, unknown>()
  constructor(readonly ownerDocument: { createElement(): FakeElement }) {
    super()
  }
  get width() {
    return this.size[0]
  }
  set width(value: number) {
    this.size[0] = value
    this.clears++
  }
  get height() {
    return this.size[1]
  }
  set height(value: number) {
    this.size[1] = value
    this.clears++
  }
  setAttribute() {}
  append(...children: FakeElement[]) {
    this.children.push(...children)
  }
  appendChild(child: FakeElement) {
    child.parentNode = this
    this.children.push(child)
  }
  removeChild() {}
  remove() {}
  getContext(type: string) {
    if (!this.contexts.has(type))
      this.contexts.set(
        type,
        type === '2d'
          ? context({
              fillStyle: '#000000',
              measureText: (text: string) => ({ width: text.length * 8 }),
              fillText: (text: string) => this.text.push(text)
            })
          : context({
              isContextLost: () => this.lost,
              getExtension: () => null,
              getAttribLocation: () => 0
            })
      )
    return this.contexts.get(type)
  }
}

function snapshot(): RenderSnapshot {
  const frames: RenderSnapshot[] = []
  const engine = createGraphEngine({
    graph: { nodes: [{ id: 'a', label: 'Alpha', position: { x: 0, y: 0 } }] },
    viewport: createViewport({ width: 400, height: 300 }),
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      render: (frame) => void frames.push(frame),
      pick: () => null
    }
  })
  engine.render()
  engine.destroy()
  return frames.at(-1)!
}

function mount(options: WebGLGraphRendererOptions = {}, page = {}) {
  const document = {
    ...page,
    createElement: (): FakeElement => new FakeElement(document)
  }
  const container = document.createElement()
  const renderer = new WebGLGraphRenderer({ pixelRatio: () => 1, ...options })
  renderer.mount(container as unknown as HTMLElement)
  renderer.resize({ width: 400, height: 300 })
  const [gl, labels] = container.children[0].children
  return { renderer, gl, labels }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('WebGLGraphRenderer in a browser', () => {
  it('keeps the painted frame after a resize until the next frame replaces it', () => {
    const { renderer, gl, labels } = mount()
    const frame = snapshot()
    renderer.render(frame)
    expect(renderer.backend).toBe('webgl')
    gl.clears = labels.clears = 0

    renderer.resize({ width: 500, height: 320 })
    expect([gl.clears, labels.clears]).toEqual([0, 0])
    expect(gl.style).toMatchObject({ width: '500px', height: '320px' })

    renderer.render(frame)
    for (const canvas of [gl, labels])
      expect([canvas.width, canvas.height]).toEqual([500, 320])
    renderer.destroy()
  })

  it('places labels again that a slow first frame left out', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let now = 0
    // The first frame spends the whole placement budget at once.
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => {
      now += 20
      return now
    })
    const { renderer, labels } = mount({ labels: { mode: 'placement' } })
    renderer.render(snapshot())
    expect(renderer.backend).toBe('webgl')
    expect(renderer.getLabelPlacements()?.exhausted).toBe('time')
    expect(labels.text).toEqual([])

    clock.mockImplementation(() => now)
    vi.advanceTimersByTime(200)
    expect(labels.text).toEqual(['Alpha'])
    expect(renderer.getLabelPlacements()?.exhausted).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
    renderer.destroy()
  })

  it('measures labels again after fonts change', async () => {
    const { renderer, labels } = mount()
    const context = labels.getContext('2d') as {
      measureText(text: string): { width: number }
    }
    const measure = vi.spyOn(context, 'measureText')
    renderer.invalidateLabels()
    const frame = snapshot()
    renderer.render(frame)
    renderer.pickLabel({ x: 0, y: 0 })
    renderer.render(frame)
    expect(measure).toHaveBeenCalledTimes(1)
    labels.text.length = 0

    renderer.invalidateLabels()
    renderer.invalidateLabels()
    expect(labels.text).toEqual([])
    await Promise.resolve()
    expect(labels.text).toEqual(['Alpha'])
    expect(measure).toHaveBeenCalledTimes(2)

    // With an engine attached, the engine decides when to draw.
    const invalidated = vi.fn()
    renderer.setInvalidationHandler(invalidated)
    renderer.invalidateLabels()
    expect(invalidated).toHaveBeenCalledTimes(1)
    await Promise.resolve()
    expect(labels.text).toEqual(['Alpha'])

    renderer.destroy()
    expect(() => renderer.invalidateLabels()).toThrow('destroyed')
  })

  it('draws once when a web font of its labels arrives late', async () => {
    const fonts = new EventTarget()
    const { renderer, labels } = mount({}, { fonts })
    renderer.render(snapshot())
    const family = snapshot().labels[0].style.fontFamily.split(',')[0]
    const load = (name: string) =>
      fonts.dispatchEvent(
        Object.assign(new Event('loadingdone'), {
          fontfaces: [{ family: name }]
        })
      )
    labels.text.length = 0
    load('Other Font')
    await Promise.resolve()
    expect(labels.text).toEqual([])
    load(family)
    await Promise.resolve()
    expect(labels.text).toEqual(['Alpha'])
    renderer.unmount()
    load(family)
    await Promise.resolve()
    expect(labels.text).toEqual(['Alpha'])
    renderer.destroy()
  })

  it('repaints after losing and restoring the context without an engine', () => {
    const changes: string[] = []
    const { renderer, gl } = mount({
      onBackendChange: ({ backend }) => changes.push(backend)
    })
    renderer.render(snapshot())

    gl.lost = true
    gl.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    expect(renderer.getFrameReport()).toMatchObject({
      backend: 'canvas',
      fallbackReason: 'context-lost'
    })
    gl.lost = false
    gl.dispatchEvent(new Event('webglcontextrestored'))
    expect(renderer.backend).toBe('webgl')
    expect(changes).toEqual(['webgl', 'canvas', 'webgl'])
    renderer.destroy()
  })
})
