// Minimal DOM double for the spatial renderer: enough for lifecycle and
// input logic, not for pixels. Pixels and real picking are covered by
// tests/e2e/spatial.spec.ts.
type Handler = (event: unknown) => void

export function fakeDom(options: { noContext?: boolean } = {}) {
  const context = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === 'measureText' ? () => ({ width: 10 }) : () => undefined,
      set: () => true
    }
  )
  const listeners = new Map<string, number>()
  const frames = new Map<number, () => void>()
  let nextFrame = 1
  const observers = new Set<object>()
  const handlers = new Map<string, Set<Handler>>()
  const track = (target: { add: number }) => ({
    addEventListener(type: string, handler: Handler) {
      listeners.set(type, (listeners.get(type) ?? 0) + 1)
      if (!handlers.has(type)) handlers.set(type, new Set())
      handlers.get(type)!.add(handler)
      target.add += 1
    },
    removeEventListener(type: string, handler: Handler) {
      listeners.set(type, (listeners.get(type) ?? 0) - 1)
      handlers.get(type)?.delete(handler)
      target.add -= 1
    }
  })
  const fire = (type: string, event: Record<string, unknown>) => {
    const full = {
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      clientX: 0,
      clientY: 0,
      defaultPrevented: false,
      preventDefault() {
        full.defaultPrevented = true
      },
      ...event
    }
    for (const handler of handlers.get(type) ?? []) handler(full)
    return full
  }
  const counter = { add: 0 }
  const children = new Set<object>()
  const makeElement = (tag: string) => {
    const element: Record<string, unknown> = {
      tagName: tag,
      style: {},
      dataset: {},
      attributes: new Map<string, string>(),
      textContent: '',
      width: 0,
      height: 0,
      tabIndex: -1,
      ...track(counter),
      setAttribute(name: string, value: string) {
        ;(element.attributes as Map<string, string>).set(name, value)
      },
      getAttribute(name: string) {
        return (element.attributes as Map<string, string>).get(name) ?? null
      },
      getContext: () => (options.noContext ? null : context),
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: 400,
        height: 300
      }),
      remove() {
        children.delete(element)
      },
      focus() {},
      setPointerCapture() {},
      releasePointerCapture() {},
      toDataURL() {
        return `data:image/png;base64,${btoa('png')}`
      }
    }
    return element
  }
  const view = {
    devicePixelRatio: 2,
    requestAnimationFrame(callback: () => void) {
      const id = nextFrame++
      frames.set(id, callback)
      return id
    },
    cancelAnimationFrame(id: number) {
      frames.delete(id)
    },
    ResizeObserver: class {
      constructor() {
        observers.add(this)
      }
      observe() {}
      disconnect() {
        observers.delete(this)
      }
    },
    getComputedStyle: () => ({ position: 'static' }),
    performance: { now: () => 0 }
  }
  const document = {
    visibilityState: 'visible',
    defaultView: view,
    createElement: makeElement,
    ...track({ add: 0 })
  }
  const container = {
    ...makeElement('div'),
    ownerDocument: document,
    clientWidth: 400,
    clientHeight: 300,
    append(...nodes: object[]) {
      for (const node of nodes) children.add(node)
    }
  }
  const flush = () => {
    const pending = [...frames.values()]
    frames.clear()
    for (const callback of pending) callback()
  }
  return { container, children, frames, observers, listeners, flush, fire }
}
