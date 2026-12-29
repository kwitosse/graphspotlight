// @vitest-environment happy-dom
import '@angular/compiler'
import {
  Component,
  createComponent,
  provideZonelessChangeDetection,
  signal
} from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import { act, createElement, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, shallowRef } from 'vue'
import {
  GraphComponent as AngularGraph,
  GraphEdgeContentComponent,
  GraphEdgeDirective
} from '@graphspotlight/angular'
import {
  attachGraphEdgeContent,
  attachGraphEdgeLine,
  attachGraphGrid,
  createGraphEngine,
  type GraphEdgeContentItem,
  type GraphEdgeContentOptions,
  type GraphEdgeContentRenderOptions,
  type GraphEdgeLineItem,
  type GraphEngine
} from '@graphspotlight/engine'
import { Graph, GraphEdgeContent } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  GraphEdgeContent as VueEdgeContent,
  Graph as VueGraph
} from '@graphspotlight/vue'

import SvelteHost from './fixtures/SvelteEdgeContent.svelte'
import { mockCardPage, settle } from './support/node-cards'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)

const graph = {
  nodes: [
    { id: 'a', label: 'Mill', position: { x: -100, y: 0 } },
    { id: 'b', label: 'Bakery', position: { x: 100, y: 0 } },
    { id: 'c', label: 'Shop', position: { x: 100, y: 100 } }
  ],
  edges: [
    { id: 'ab', source: 'a', target: 'b', label: 'Flour', data: { tons: 4 } },
    { id: 'bc', source: 'b', target: 'c', label: 'Bread', data: { tons: 2 } }
  ]
}
const defaultViewport = { center: { x: 0, y: 0 }, zoom: 1 }

let container: HTMLElement
let cleanups: (() => void)[]
const errors: unknown[] = []

beforeEach(() => {
  container = mockCardPage()
  cleanups = []
  errors.length = 0
})
afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  container.remove()
  vi.restoreAllMocks()
  expect(errors).toEqual([])
})

/** Edge contents that people can see. */
const contents = () =>
  [
    ...document.querySelectorAll<HTMLElement>('[data-graphspotlight-card]')
  ].filter(({ style }) => style.visibility === 'visible')
const texts = () => contents().map(({ textContent }) => textContent!.trim())
/** Where the center of a content is in the graph. */
const place = (element: HTMLElement | undefined) =>
  /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)/
    .exec(element?.style.transform ?? '')
    ?.slice(1)
    .map(Number)

describe('attachGraphEdgeContent', () => {
  type Tons = { tons: number }
  type Item = GraphEdgeContentItem<Tons>
  let engine: GraphEngine<unknown, Tons>
  beforeEach(() => {
    engine = createGraphEngine<unknown, Tons>({
      graph,
      renderer: new CanvasGraphRenderer()
    })
    engine.mount(container)
    engine.setViewport(defaultViewport)
    engine.render()
    cleanups.push(() => engine.destroy())
  })
  const attach = (options: Partial<GraphEdgeContentRenderOptions<Tons>> = {}) =>
    attachGraphEdgeContent(engine, {
      render: (element, { label, data }) => {
        element.textContent = `${label} ${data?.tons} t`
      },
      ...options
    })
  const drawnNames = () =>
    ['ab', 'bc'].filter(
      (id) => engine.getItemPlace({ type: 'edge', id })!.labels.length > 0
    )

  it('puts content on the line and follows nodes', () => {
    attach()
    expect(texts()).toEqual(['Flour 4 t', 'Bread 2 t'])
    expect(place(contents()[0])).toEqual([0, 0])
    const x = () => place(contents()[1])![0]
    expect(x()).toBeCloseTo(100)
    engine.updateNodePosition('c', { x: 300, y: 100 })
    engine.render()
    expect(x()).toBeCloseTo(200, -1)
    // The other edge did not move.
    expect(place(contents()[0])).toEqual([0, 0])
  })

  it('only moves one layer with the camera', () => {
    const render = vi.fn()
    attach({ render })
    const [first] = contents()
    const before = first.style.cssText
    engine.setViewport({ center: { x: 50, y: 20 }, zoom: 2 })
    engine.render()
    expect(render).toHaveBeenCalledTimes(2)
    expect(first.style.cssText).toBe(before)
    expect(first.parentElement!.style.transform).toBe('matrix(2,0,0,2,300,160)')
  })

  it('keeps its size with fixedSize', () => {
    attach({ fixedSize: true, at: 0.75 })
    const [x] = place(contents()[0])!
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 2 })
    engine.render()
    const [first] = contents()
    expect(first.parentElement!.style.transform).toMatch(/^matrix\(1,0,0,1,/)
    expect(place(first)![0]).toBeGreaterThan(x * 1.8)
  })

  it('takes the place of the drawn name', () => {
    expect(drawnNames()).toEqual(['ab', 'bc'])
    const content = attach({ when: ({ id }) => id === 'ab' })
    engine.render()
    expect(texts()).toEqual(['Flour 4 t'])
    expect(drawnNames()).toEqual(['bc'])
    content.update({ render: () => undefined, keepLabel: true })
    engine.render()
    expect(contents()).toHaveLength(2)
    expect(drawnNames()).toEqual(['ab', 'bc'])
    content.update({ render: () => undefined })
    content()
    engine.render()
    expect(contents()).toEqual([])
    expect(drawnNames()).toEqual(['ab', 'bc'])
  })

  it('renders an edge again only when it changes', () => {
    const clean = vi.fn()
    const seen: Item[] = []
    attach({
      render: (_, edge) => {
        seen.push(edge)
        return clean
      }
    })
    seen.length = 0
    engine.setInteractionState({ selectedEdgeIds: ['bc'] })
    engine.render()
    expect(seen).toMatchObject([{ id: 'bc', selected: true }])
    expect(clean).toHaveBeenCalledTimes(1)
    engine.store.updateEdgeData('ab', { tons: 9 })
    engine.render()
    expect(seen.slice(1)).toMatchObject([
      { id: 'ab', sourceId: 'a', targetId: 'b', data: { tons: 9 } }
    ])
  })

  it('counts as its edge for the pointer', () => {
    attach()
    // Content is 90 pixels wide and 60 high, the line only a few.
    expect(engine.pick({ x: 400, y: 222 })).toMatchObject({
      type: 'edge',
      edgeId: 'ab'
    })
    expect(engine.pick({ x: 400, y: 240 })?.type).not.toBe('edge')
  })

  it('shows no content far out and outside the view', () => {
    attach()
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 0.2 })
    engine.render()
    expect(contents()).toEqual([])
    engine.setViewport({ center: { x: 9000, y: 0 }, zoom: 1 })
    engine.render()
    expect(contents()).toEqual([])
    engine.setViewport(defaultViewport)
    engine.render()
    expect(texts()).toEqual(['Flour 4 t', 'Bread 2 t'])
  })

  it('keeps the field in which a person types', () => {
    attach({
      render: (element) => element.append(document.createElement('input'))
    })
    contents()[0].querySelector('input')!.focus()
    engine.setViewport({ center: { x: 9000, y: 0 }, zoom: 1 })
    engine.render()
    expect(document.activeElement?.tagName).toBe('INPUT')
    expect(contents()).toHaveLength(1)
  })

  it('removes the content of removed edges and of a destroyed graph', () => {
    attach()
    engine.store.removeEdge('ab')
    engine.render()
    expect(texts()).toEqual(['Bread 2 t'])
    engine.destroy()
    expect(contents()).toEqual([])
  })

  it('says what is wrong with an option', () => {
    expect(() => attach({ at: 50 })).toThrow('from 0 to 1')
    expect(() => attach({ minZoom: -1 })).toThrow('must not be negative')
  })
})

describe('attachGraphEdgeLine', () => {
  let engine: GraphEngine
  let renderer: CanvasGraphRenderer
  beforeEach(() => {
    renderer = new CanvasGraphRenderer()
    engine = createGraphEngine({ graph, renderer })
    engine.mount(container)
    engine.setViewport(defaultViewport)
    engine.render()
    cleanups.push(() => engine.destroy())
  })
  const draw = (group: SVGGElement, { id, path }: GraphEdgeLineItem) => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.id = `line-${id}`
    line.setAttribute('d', path)
    group.replaceChildren(line)
  }
  const line = (id: string) => container.querySelector(`#line-${id}`)
  const drawnLines = () =>
    (renderer.exportSvg().svg.match(/<path[^>]*>/g) ?? []).length

  it('draws the course of the edge below the nodes and follows them', () => {
    const items: GraphEdgeLineItem[] = []
    attachGraphEdgeLine(engine, {
      render(group, edge) {
        items.push(edge)
        draw(group, edge)
      }
    })
    const [first] = items
    expect(first).toMatchObject({
      id: 'ab',
      label: 'Flour',
      middlePoint: { x: 0, y: 0 }
    })
    // It ends at the borders of the nodes, not in their centers.
    expect(first.sourcePoint.x).toBeGreaterThan(-100)
    expect(first.targetPoint.x).toBeLessThan(100)
    expect(line('ab')!.getAttribute('d')).toBe(
      `M ${first.sourcePoint.x} 0 L ${first.targetPoint.x} 0`
    )
    const area = line('ab')!.closest('div')!
    expect(area.style.zIndex).toBe('-1')

    items.length = 0
    engine.setViewport({ center: { x: 10, y: 0 }, zoom: 2 })
    engine.render()
    expect(items).toEqual([])
    engine.updateNodePosition('c', { x: 200, y: 200 })
    engine.render()
    expect(items.map(({ id }) => id)).toEqual(['bc'])
    expect(items[0].middlePoint.x).toBeGreaterThan(120)
  })

  it('takes the place of the drawn line, which can still be picked', () => {
    vi.spyOn(renderer, 'render')
    const lines = attachGraphEdgeLine(engine, {
      when: ({ id }) => id === 'ab',
      render: draw
    })
    engine.render()
    expect(line('ab')).not.toBeNull()
    expect(line('bc')).toBeNull()
    const strokes = () =>
      vi
        .mocked(renderer.render)
        .mock.lastCall![0].edges.map(
          ({ style }) => style.stroke === 'rgb(0 0 1 / 0)'
        )
    expect(strokes()).toEqual([true, false])
    // Also while the edge is active, when others get a stroke of their own.
    engine.setInteractionState({ hoveredEdgeId: 'ab' })
    engine.render()
    expect(strokes()).toEqual([true, false])
    const glow = container.querySelector('g[stroke-opacity] path')
    expect(glow?.getAttribute('d')).toBe(line('ab')!.getAttribute('d'))
    expect(engine.pick({ x: 400, y: 200 })).toMatchObject({ edgeId: 'ab' })

    lines()
    engine.render()
    expect(line('ab')).toBeNull()
    expect(strokes()).toEqual([false, false])
  })

  it('leaves an ordinary line in exports and far out', () => {
    const before = drawnLines()
    attachGraphEdgeLine(engine, { render: draw })
    engine.render()
    expect(renderer.exportSvg().svg).not.toContain('rgb(0 0 1')
    expect(drawnLines()).toBe(before)
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 0.2 })
    engine.render()
    expect(line('ab')).toBeNull()
    engine.setViewport(defaultViewport)
    engine.render()
    expect(line('ab')).not.toBeNull()
  })

  it('shares the space below the nodes with a grid', () => {
    const setBackdrop = vi.spyOn(renderer, 'setBackdrop')
    const lines = attachGraphEdgeLine(engine, { render: draw })
    expect(setBackdrop).toHaveBeenLastCalledWith(expect.anything())
    const grid = attachGraphGrid(engine)
    lines()
    // The grid still needs a canvas that lets it shine through.
    expect(setBackdrop).toHaveBeenLastCalledWith(expect.anything())
    grid()
    expect(setBackdrop).toHaveBeenLastCalledWith(null)
    expect(container.style.isolation).toBe('')
  })
})

type Inputs = GraphEdgeContentOptions & { readonly note?: string }
type Mount = (inputs?: Inputs) => Promise<(next: Inputs) => Promise<void>>
const nameOf = (edge: GraphEdgeContentItem, note = '') =>
  `${edge.label}${note}${edge.selected ? ' *' : ''}`
const onError = (error: unknown) => errors.push(error)

const mountReact: Mount = async (inputs) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(container)
  let current = inputs
  const render = () =>
    act(async () => {
      const { note, ...options } = current ?? {}
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(
            Graph,
            { graph, defaultViewport, onError } as never,
            createElement(GraphEdgeContent, {
              ...options,
              children: (edge: GraphEdgeContentItem) =>
                createElement('button', { type: 'button' }, nameOf(edge, note))
            })
          )
        )
      )
      await settle()
    })
  await render()
  cleanups.push(() => {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  })
  return async (next) => {
    current = { ...current, ...next }
    await render()
  }
}

const mountVue: Mount = async (inputs) => {
  const current = shallowRef<Inputs>(inputs ?? {})
  const app = createApp(
    defineComponent({
      setup: () => () => {
        const { note, ...options } = current.value
        return h(VueGraph, { graph, defaultViewport, onError } as never, {
          default: () =>
            h(VueEdgeContent, options as never, {
              default: ({ edge }: { edge: GraphEdgeContentItem }) =>
                h('button', { type: 'button' }, nameOf(edge, note))
            })
        })
      }
    })
  )
  app.mount(container)
  cleanups.push(() => app.unmount())
  await settle()
  return async (next) => {
    current.value = { ...current.value, ...next }
    await settle()
  }
}

const mountSvelte: Mount = async (inputs) => {
  const host = mount(SvelteHost, {
    target: container,
    props: { initial: { graph, defaultViewport, onerror: onError, ...inputs } }
  }) as { update(inputs: Inputs): void }
  cleanups.push(() => void unmount(host))
  await settle()
  return async (next) => {
    host.update(next)
    await settle()
  }
}

let hosts = 0
const mountAngular: Mount = async (inputs) => {
  class Host {
    readonly graph = graph
    readonly viewport = defaultViewport
    readonly inputs = signal<Inputs>(inputs ?? {})
    readonly onError = onError
  }
  Component({
    selector: `edge-content-host-${hosts++}`,
    standalone: true,
    imports: [AngularGraph, GraphEdgeContentComponent, GraphEdgeDirective],
    template: `<graphspotlight-graph
      [graph]="graph"
      [defaultViewport]="viewport"
      (error)="onError($event)"
    >
      <graphspotlight-edge-content
        [when]="$any(inputs().when)"
        [at]="$any(inputs().at)"
      >
        <ng-template graphspotlightEdge let-edge>
          <button type="button"
            >{{ edge.label }}{{ inputs().note }}{{ edge.selected ? ' *' : '' }}</button
          >
        </ng-template>
      </graphspotlight-edge-content>
    </graphspotlight-graph>`
  })(Host)
  const app = await createApplication({
    providers: [provideZonelessChangeDetection()]
  })
  const view = createComponent(Host, {
    environmentInjector: app.injector,
    hostElement: container.appendChild(document.createElement('div'))
  })
  app.attachView(view.hostView)
  cleanups.push(() => app.destroy())
  await settle()
  return async (next) => {
    view.instance.inputs.update((old) => ({ ...old, ...next }))
    await settle()
  }
}

describe.each([
  ['React', mountReact],
  ['Vue', mountVue],
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('components on edges in %s', (_name, mountGraph) => {
  it('shows them on the lines and follows the app', async () => {
    const update = await mountGraph()
    expect(texts()).toEqual(['Flour', 'Bread'])
    expect(place(contents()[0])).toEqual([0, 0])
    const [first] = contents()
    await update({ note: ' fresh', at: 0.25 })
    expect(texts()).toEqual(['Flour fresh', 'Bread fresh'])
    expect(contents()[0]).toBe(first)
    expect(place(first)![0]).toBeLessThan(-20)
  })

  it('chooses edges with when, and shows the selection', async () => {
    const update = await mountGraph({ when: ({ id }) => id === 'bc' })
    expect(texts()).toEqual(['Bread'])
    await update({ when: ({ id }) => id === 'ab' })
    expect(texts()).toEqual(['Flour'])
    // Next to the button, still on the content.
    const init = {
      bubbles: true,
      cancelable: true,
      isPrimary: true,
      pointerId: 1,
      button: 0,
      clientX: 400,
      clientY: 200
    }
    const [content] = contents()
    const press = async () => {
      content.dispatchEvent(
        new PointerEvent('pointerdown', { ...init, buttons: 1 })
      )
      content.dispatchEvent(new PointerEvent('pointerup', init))
      await settle()
    }
    await (_name === 'React' ? act(press) : press())
    expect(texts()).toEqual(['Flour *'])
  })

  it('gives the focus to the graph when its content goes away', async () => {
    const update = await mountGraph()
    const [first, second] = contents().map((content) =>
      content.querySelector('button')!
    )
    first.focus()
    await update({ when: ({ id }) => id === 'ab' })
    expect(texts()).toEqual(['Flour'])
    expect(document.activeElement).toBe(first)
    await update({ when: ({ id }) => id === 'bc' })
    expect(second.isConnected).toBe(false)
    const { activeElement } = document
    expect(activeElement).not.toBe(document.body)
    expect(activeElement!.contains(contents()[0])).toBe(true)

    // Without the focus, the page stays as it is.
    ;(activeElement as HTMLElement).blur()
    await update({ when: () => false })
    expect(contents()).toEqual([])
    expect(document.activeElement).toBe(document.body)
  })
})
