// @vitest-environment happy-dom
import '@angular/compiler'
import {
  createComponent,
  EventEmitter,
  NgZone,
  provideZonelessChangeDetection,
  type ApplicationRef,
  type Provider
} from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GraphComponent } from '@graphspotlight/angular'
import type { GraphEngine } from '@graphspotlight/engine'
import type { GraphProps } from '@graphspotlight/svelte'

import SvelteHost from './fixtures/SvelteGraphHost.svelte'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)

type Inputs = Omit<GraphProps, 'children' | `on${string}`>

interface Mounted {
  readonly engine: () => GraphEngine
  readonly surface: () => HTMLElement
  update(inputs: Partial<Inputs>): Promise<void>
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
let container: HTMLElement
let size: { width: number; height: number }
let cleanups: (() => void)[]

const surface = () => container.querySelector<HTMLElement>('[role="region"]')!

async function mountSvelte(
  initial: Inputs,
  onerror?: (error: unknown) => void
): Promise<Mounted> {
  let engine: GraphEngine | undefined
  const host = mount(SvelteHost, {
    target: container,
    props: {
      initial: {
        ...initial,
        onready: (ready: GraphEngine) => (engine = ready),
        ...(onerror && { onerror })
      }
    }
  }) as { update(inputs: Partial<Inputs>): void }
  cleanups.push(() => void unmount(host))
  await settle()
  return {
    engine: () => engine!,
    surface,
    async update(inputs) {
      host.update(inputs)
      await settle()
    }
  }
}

async function mountAngular(
  initial: Inputs,
  onerror?: (error: unknown) => void,
  extra: {
    readonly providers?: Provider[]
    readonly listen?: (graph: GraphComponent) => void
  } = {}
): Promise<Mounted> {
  const app: ApplicationRef = await createApplication({
    providers: [provideZonelessChangeDetection(), ...(extra.providers ?? [])]
  })
  const view = createComponent(GraphComponent, {
    environmentInjector: app.injector,
    hostElement: container.appendChild(document.createElement('div'))
  })
  let engine: GraphEngine | undefined
  view.instance.ready.subscribe((ready) => (engine = ready))
  if (onerror) view.instance.error.subscribe(onerror)
  extra.listen?.(view.instance)
  const set = (inputs: Partial<Inputs>) => {
    for (const [name, value] of Object.entries(inputs))
      view.setInput(name, value)
  }
  set(initial)
  app.attachView(view.hostView)
  cleanups.push(() => app.destroy())
  await settle()
  return {
    engine: () => engine!,
    surface,
    async update(inputs) {
      set(inputs)
      await settle()
    }
  }
}

beforeEach(() => {
  cleanups = []
  size = { width: 600, height: 400 }
  // happy-dom has no Canvas. Any call and any property is fine here.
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
    () => size.width
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
    () => size.height
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, size.width, size.height)
  )
  container = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  container.remove()
  vi.restoreAllMocks()
})

const placed = (ids: readonly string[], x = 0) => ({
  nodes: ids.map((id, index) => ({
    id,
    label: id,
    position: { x: x + index * 200, y: 0 }
  }))
})

describe.each([
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('%s inputs', (_name, mountGraph) => {
  it('gives touch to the page and back after mounting', async () => {
    const graph = await mountGraph({ graph: placed(['a', 'b']) })
    expect(graph.surface().style.touchAction).toBe('none')
    await graph.update({ interactive: { touchOwnership: 'page' } })
    expect(graph.surface().style.touchAction).toBe('auto')
    await graph.update({ interactive: {} })
    expect(graph.surface().style.touchAction).toBe('none')
  })
  it('ends a drag when a new graph arrives', async () => {
    const graph = await mountGraph({
      graph: placed(['a', 'b']),
      createLayout: null
    })
    const engine = graph.engine()
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    engine.render()
    const pointer = (type: string, x: number) =>
      graph.surface().dispatchEvent(
        new PointerEvent(type, {
          clientX: x,
          clientY: 200,
          pointerId: 1,
          pointerType: 'mouse',
          buttons: 1,
          isPrimary: true,
          bubbles: true
        })
      )
    const failure = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('error', failure)
    cleanups.push(() => window.removeEventListener('error', failure))
    pointer('pointerdown', 300)
    pointer('pointermove', 320)
    expect(engine.snapshot().nodes[0]!.position?.x).toBe(20)
    await graph.update({ graph: placed(['b', 'c'], 40) })
    const position = () => engine.snapshot().nodes.map((n) => n.position?.x)
    pointer('pointermove', 350)
    pointer('pointerup', 350)
    expect(failure).not.toHaveBeenCalled()
    expect(position()).toEqual([40, 240])
    expect(engine.getInteractionState().draggingNodeId).toBeNull()
  })
  it('frames own positions as asked', async () => {
    const own = placed(['a', 'b'], 900)
    const graph = await mountGraph({ graph: own, fitToViewOnLayout: false })
    expect(graph.engine().getViewport().center.x).toBe(0)
    await graph.update({
      fitToViewOnLayout: { padding: 100 },
      graph: { ...own }
    })
    const { center, zoom } = graph.engine().getViewport()
    expect(center.x).toBe(1000)
    expect(zoom).toBe(2)
  })

  it('frames own positions once a hidden graph is shown', async () => {
    size = { width: 0, height: 0 }
    const graph = await mountGraph({ graph: placed(['a', 'b'], 900) })
    size = { width: 600, height: 400 }
    const engine = graph.engine()
    engine.resize(size)
    engine.render()
    expect(engine.getViewport().center.x).toBe(1000)
    expect(engine.getViewport().zoom).toBe(3)
  })
  it('logs an invalid graph unless the app listens for errors', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const invalid = { nodes: [{ id: 'a' }, { id: 'a' }] }
    const silent = await mountGraph({ graph: placed(['a']) })
    await silent.update({ graph: invalid })
    expect(log).toHaveBeenCalledOnce()
    expect(String(log.mock.calls[0]![0])).toContain('duplicates existing node')

    const onerror = vi.fn()
    const handled = await mountGraph({ graph: placed(['a']) }, onerror)
    await handled.update({ graph: invalid })
    expect(onerror).toHaveBeenCalledOnce()
    expect(log).toHaveBeenCalledOnce()
  })
})

describe('Angular listeners', () => {
  it('run inside the zone, which refreshes templates with plain fields', async () => {
    let inside = false
    // Stands in for the zone of an app that loads zone.js.
    const zone = {
      onUnstable: new EventEmitter(),
      onMicrotaskEmpty: new EventEmitter(),
      onStable: new EventEmitter(),
      onError: new EventEmitter(),
      hasPendingMicrotasks: false,
      hasPendingMacrotasks: false,
      isStable: true,
      run<T>(callback: () => T): T {
        const outer = inside
        inside = true
        try {
          return callback()
        } finally {
          inside = outer
        }
      },
      runGuarded: <T>(callback: () => T) => callback(),
      runTask: <T>(callback: () => T) => callback(),
      runOutsideAngular<T>(callback: () => T): T {
        const outer = inside
        inside = false
        try {
          return callback()
        } finally {
          inside = outer
        }
      }
    }
    const heard: [string, boolean][] = []
    await mountAngular({ graph: placed(['a', 'b']) }, undefined, {
      providers: [{ provide: NgZone, useValue: zone }],
      listen(graph) {
        graph.ready.subscribe(() => heard.push(['ready', inside]))
        graph.selectionChange.subscribe(() => heard.push(['select', inside]))
      }
    })
    const list = container.querySelector<HTMLElement>('[role="listbox"]')!
    list.focus()
    list.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
    expect(heard).toEqual([
      ['ready', true],
      ['select', true]
    ])
  })
})
