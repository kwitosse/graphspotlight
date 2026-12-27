/**
 * Mounts `Graph` in each framework with the same props. A test file that uses it
 * has to replace `svelte` with its browser build, see pins-in-frameworks.
 */
import '@angular/compiler'
import { createComponent, provideZonelessChangeDetection } from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import * as React from 'react'
import { createRoot } from 'react-dom/client'
import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, vi } from 'vitest'
import { createApp, h, shallowRef } from 'vue'
import { GraphComponent } from '@graphspotlight/angular'
import type { GraphEngine } from '@graphspotlight/engine'
import { Graph as ReactGraph } from '@graphspotlight/react'
import type { GraphProps } from '@graphspotlight/svelte'
import { Graph as VueGraph } from '@graphspotlight/vue'

import SvelteHost from '../fixtures/SvelteGraphHost.svelte'

/** Props that every component has under the same name. */
export type Inputs = Partial<GraphProps>

export interface Mounted {
  readonly engine: () => GraphEngine
  update(inputs: Inputs): Promise<void>
}
/** Listeners by the name of the event, such as `nodeClick`. */
type Listeners = Readonly<Record<string, (value: never) => void>>
export type Mount = (inputs: Inputs, listeners?: Listeners) => Promise<Mounted>

const PIN_EVENTS: Readonly<Record<string, string>> = {
  React: 'onPinnedNodesChange',
  Vue: 'onUpdate:pinnedNodeIds',
  Svelte: 'onpinnedNodesChange',
  Angular: 'pinnedNodeIdsChange'
}
function named(framework: string, listeners: Listeners = {}): Listeners {
  return Object.fromEntries(
    Object.entries(listeners).map(([name, listener]) => [
      name === 'pins'
        ? PIN_EVENTS[framework]!
        : framework === 'Angular'
          ? name
          : framework === 'Svelte'
            ? `on${name}`
            : `on${name[0]!.toUpperCase()}${name.slice(1)}`,
      listener
    ])
  )
}

let container: HTMLElement
let cleanups: (() => void)[] = []
export const settle = () => new Promise((resolve) => setTimeout(resolve, 60))

const mountReact: Mount = async (initial, listeners) => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(container)
  let engine: GraphEngine | undefined
  let props = initial
  const update = async (inputs: Inputs) => {
    props = { ...props, ...inputs }
    await React.act(async () => {
      root.render(
        React.createElement(ReactGraph, {
          graph: { nodes: [] },
          ...(props as object),
          ...named('React', listeners),
          onReady: (api) => (engine = api.getEngine()!)
        })
      )
      await settle()
    })
  }
  cleanups.push(() => React.act(() => root.unmount()))
  await update({})
  return { engine: () => engine!, update }
}

const mountVue: Mount = async (initial, listeners) => {
  const props = shallowRef(initial)
  let engine: GraphEngine | undefined
  const app = createApp(() =>
    h(VueGraph, {
      graph: { nodes: [] },
      ...props.value,
      ...named('Vue', listeners),
      onReady: (api: { getEngine(): GraphEngine | null }) =>
        (engine = api.getEngine()!)
    })
  )
  app.mount(container)
  cleanups.push(() => app.unmount())
  await settle()
  return {
    engine: () => engine!,
    async update(inputs) {
      props.value = { ...props.value, ...inputs }
      await settle()
    }
  }
}

const mountSvelte: Mount = async (initial, listeners) => {
  let engine: GraphEngine | undefined
  const host = mount(SvelteHost, {
    target: container,
    props: {
      initial: {
        ...initial,
        ...named('Svelte', listeners),
        onready: (ready: GraphEngine) => (engine = ready)
      }
    }
  }) as { update(inputs: Inputs): void }
  cleanups.push(() => void unmount(host))
  await settle()
  return {
    engine: () => engine!,
    async update(inputs) {
      host.update(inputs)
      await settle()
    }
  }
}

const mountAngular: Mount = async (initial, listeners) => {
  const app = await createApplication({
    providers: [provideZonelessChangeDetection()]
  })
  const view = createComponent(GraphComponent, {
    environmentInjector: app.injector,
    hostElement: container.appendChild(document.createElement('div'))
  })
  let engine: GraphEngine | undefined
  view.instance.ready.subscribe((ready) => (engine = ready))
  for (const [name, listener] of Object.entries(named('Angular', listeners)))
    (
      view.instance[name as 'longPress'] as {
        subscribe(listener: (value: never) => void): unknown
      }
    ).subscribe(listener)
  const set = (inputs: Inputs) => {
    for (const [name, value] of Object.entries(inputs))
      view.setInput(name, value)
  }
  set(initial)
  app.attachView(view.hostView)
  cleanups.push(() => app.destroy())
  await settle()
  return {
    engine: () => engine!,
    async update(inputs) {
      set(inputs)
      await settle()
    }
  }
}

export const mounts: readonly (readonly [string, Mount])[] = [
  ['React', mountReact],
  ['Vue', mountVue],
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
]

/** Gives every test an element of 600 by 400 pixels and a Canvas without output. */
export function useFrameworks(): void {
  beforeEach(() => {
    cleanups = []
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
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 600, 400)
    )
    container = document.body.appendChild(document.createElement('div'))
  })
  afterEach(() => {
    for (const cleanup of cleanups) cleanup()
    container.remove()
    vi.restoreAllMocks()
  })
}
