// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createApp, h, reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Graph as ReactGraph } from '@graphspotlight/react'
import { Graph as VueGraph } from '@graphspotlight/vue'

const graph = { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] }

interface Look {
  readonly className?: string
  readonly style?: Record<string, string>
}

let parent: HTMLElement
let observers: Map<() => void, Element[]>
let unmount: () => unknown

/** The block layout rules that matter here, because happy-dom has none. */
function heightOf(element: Element): number {
  const { style, classList } = element as HTMLElement
  if (style.display === 'none') return 0
  if (style.height === '100%' && element.parentElement)
    return element.parentElement === parent ? Number(parent.dataset.height) : 0
  if (style.height !== '') return parseFloat(style.height)
  if (classList.contains('tall')) return 120
  return style.contain === 'size' || element.tagName === 'CANVAS'
    ? 0
    : // The canvas is never smaller than one pixel and holds its parent open.
      element.querySelector('canvas')
      ? 1
      : 0
}
const host = () => parent.querySelector<HTMLElement>('[role="group"]')!
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
  })
async function resizeParent(height: number) {
  parent.dataset.height = String(height)
  for (const [notify, targets] of observers)
    if (targets.includes(parent)) notify()
  await settle()
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  observers = new Map()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly notify: () => void
      constructor(callback: (entries: unknown[]) => void) {
        this.notify = () => callback([])
      }
      observe(element: Element) {
        observers.set(this.notify, [
          ...(observers.get(this.notify) ?? []),
          element
        ])
      }
      disconnect() {
        observers.delete(this.notify)
      }
    }
  )
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText'
          ? (text: string) => ({ width: text.length * 6 })
          : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as never
  )
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
    function (this: HTMLElement) {
      return heightOf(this)
    }
  )
  const computed = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    const { style, classList } = element as HTMLElement
    const height = classList.contains('tall') ? '120px' : 'auto'
    return new Proxy(computed(element), {
      get: (target, key) =>
        key === 'height'
          ? style.height || height
          : (Reflect.get(target, key) as unknown)
    })
  })
  parent = document.createElement('div')
  document.body.append(parent)
})
afterEach(async () => {
  await act(async () => unmount())
  parent.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const bindings: Record<string, () => (look: Look) => Promise<void>> = {
  react() {
    const root = createRoot(parent)
    unmount = () => root.unmount()
    return async (look) => {
      await act(async () =>
        root.render(React.createElement(ReactGraph, { graph, ...look }))
      )
      await settle()
    }
  },
  vue() {
    const state = reactive<{ look: Look }>({ look: {} })
    const app = createApp({
      render: () =>
        h(VueGraph, {
          graph,
          class: state.look.className,
          style: state.look.style
        })
    })
    unmount = () => app.unmount()
    let mounted = false
    return async (look) => {
      state.look = look
      if (!mounted) app.mount(parent)
      mounted = true
      await settle()
    }
  }
}

describe.each(Object.keys(bindings))('the height of a %s graph', (name) => {
  it('is the height of the parent', async () => {
    parent.dataset.height = '300'
    await bindings[name]()({})
    expect(host().clientHeight).toBe(300)
  })

  it('comes from the app when it sets one', async () => {
    parent.dataset.height = '300'
    const render = bindings[name]()
    await render({ className: 'tall' })
    expect(host().style.height).toBe('')
    expect(host().clientHeight).toBe(120)
    await render({ style: { height: '200px' } })
    expect(host().clientHeight).toBe(200)
    await render({})
    expect(host().clientHeight).toBe(300)
    await render({ className: 'tall' })
    expect(host().clientHeight).toBe(120)
  })

  it('stays untouched until the parent has one', async () => {
    parent.dataset.height = '0'
    await bindings[name]()({})
    expect(host().style.height).toBe('')
    await resizeParent(250)
    expect(host().clientHeight).toBe(250)
  })
})
