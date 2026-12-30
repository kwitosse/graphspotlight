// @vitest-environment happy-dom
import '@angular/compiler'
import {
  Component,
  createComponent,
  provideZonelessChangeDetection,
  signal
} from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  shallowRef
} from 'vue'
import { renderToString } from 'vue/server-renderer'
import {
  GraphComponent,
  GraphNodeDirective,
  GraphRowDirective
} from '@graphspotlight/angular'
import type { GraphEngine } from '@graphspotlight/engine'
import type { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { loadLargeGraphTools } from '@graphspotlight/renderer/internal'
import {
  Graph,
  GraphRow,
  type GraphExpose,
  type GraphNodeContent
} from '@graphspotlight/vue'

import SvelteHost from './fixtures/SvelteNodeCards.svelte'
import {
  card,
  cards,
  graph,
  mockCardPage,
  press,
  rowLayout,
  settle,
  sizes,
  tables
} from './support/node-cards'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)

/** The props of the graph, and what the app around it has. */
type Inputs = Readonly<Record<string, unknown>> & {
  readonly hasCards?: boolean
  readonly note?: string
}
interface Mounted {
  readonly engine: () => GraphEngine
  update(inputs: Inputs): Promise<void>
}
type Mount = (
  inputs?: Inputs,
  onSelectedRow?: (row: unknown) => void
) => Promise<Mounted>

let container: HTMLElement
let cleanups: (() => void)[]
const errors: unknown[] = []
const onError = (error: unknown) => errors.push(error)
const initial = { graph, layout: rowLayout }

const mountVue: Mount = async (inputs, onSelectedRow) => {
  const view = shallowRef<GraphExpose | null>(null)
  const current = shallowRef<Inputs>({ ...initial, ...inputs })
  const app = createApp(
    defineComponent({
      setup: () => () => {
        const { hasCards = true, note = '', ...props } = current.value
        return h(
          Graph,
          {
            ...props,
            ref: view,
            onError,
            'onUpdate:selectedRow': onSelectedRow
          } as never,
          hasCards
            ? {
                node: (item: GraphNodeContent<{ rows?: string[] }>) => [
                  h('b', [
                    item.label,
                    note,
                    item.selected ? ' *' : '',
                    item.pinned ? ' (pinned)' : ''
                  ]),
                  ...(item.data?.rows ?? []).map((id) =>
                    h(GraphRow, { id, key: id }, () => id)
                  )
                ]
              }
            : undefined
        )
      }
    })
  )
  app.mount(container)
  cleanups.push(() => app.unmount())
  await settle()
  return {
    engine: () => view.value!.getEngine()!,
    async update(next) {
      current.value = { ...current.value, ...next }
      await settle()
    }
  }
}

const mountSvelte: Mount = async (inputs, onSelectedRow) => {
  const host = mount(SvelteHost, {
    target: container,
    props: {
      initial: {
        ...initial,
        ...inputs,
        onerror: onError,
        onselectedRowChange: onSelectedRow
      }
    }
  }) as {
    update(inputs: Inputs): void
    handle(): { getEngine(): GraphEngine | null }
  }
  cleanups.push(() => void unmount(host))
  await settle()
  return {
    engine: () => host.handle().getEngine()!,
    async update(next) {
      host.update(next)
      await settle()
    }
  }
}

let hosts = 0
const mountAngular: Mount = async (inputs, onSelectedRow) => {
  let engine: GraphEngine | undefined
  class Host {
    readonly inputs = signal<Inputs>({ ...initial, ...inputs })
    readonly onError = onError
    readonly onRow = (row: unknown) => onSelectedRow?.(row)
    readonly onReady = (ready: GraphEngine) => (engine = ready)
  }
  Component({
    selector: `test-host-${hosts++}`,
    standalone: true,
    imports: [GraphComponent, GraphNodeDirective, GraphRowDirective],
    template: `<graphspotlight-graph
      [graph]="$any(inputs()['graph'])"
      [layout]="$any(inputs()['layout'])"
      [selectedRow]="$any(inputs()['selectedRow'])"
      [pinnedNodeIds]="$any(inputs()['pinnedNodeIds'])"
      [groups]="$any(inputs()['groups'])"
      [defaultCollapsedGroupIds]="$any(inputs()['defaultCollapsedGroupIds'])"
      [defaultViewport]="$any(inputs()['defaultViewport'])"
      (ready)="onReady($event)"
      (error)="onError($event)"
      (selectedRowChange)="onRow($event)"
    >
      @if (inputs().hasCards !== false) {
        <ng-template graphspotlightNode let-node>
          <b
            >{{ node.label }}{{ inputs().note }}{{ node.selected ? ' *' : ''
            }}{{ node.pinned ? ' (pinned)' : '' }}</b
          >
          @for (id of node.data?.rows; track id) {
            <div [graphspotlightRow]="id">{{ id }}</div>
          }
        </ng-template>
      }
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
  return {
    engine: () => engine!,
    async update(next) {
      view.instance.inputs.update((old) => ({ ...old, ...next }))
      await settle()
    }
  }
}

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

const row = (id: string) =>
  container.querySelector<HTMLElement>(`[data-graphspotlight-row="${id}"]`)!
const text = (element: Element) => element.textContent!.trim()

describe.each([
  ['Vue', mountVue],
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('nodes as components in %s', (_name, mountGraph) => {
  it('draws every node and tells the layout its size', async () => {
    const { engine } = await mountGraph()
    expect(cards().map(text)).toEqual(['Gateway', 'Orders', 'Database'])
    expect(sizes).toEqual([[70, 60, 80]])
    expect(card('Orders').style.transform).toContain('translate(300px,0px)')
    expect(card('Orders').style.visibility).toBe('visible')
    // The camera shows the cards in full.
    const { center, zoom, width } = engine().getViewport()
    expect(width / 2 + (0 - 35 - center.x) * zoom).toBeGreaterThanOrEqual(23)
  })

  it('shows changes of the app without a layout', async () => {
    const { update } = await mountGraph()
    const runs = sizes.length
    await update({ note: ' late' })
    expect(text(card('Orders'))).toBe('Orders late')
    expect(sizes).toHaveLength(runs)
  })

  it('shows the selection and pins, and moves with a drag', async () => {
    const { engine } = await mountGraph({ pinnedNodeIds: ['db'] })
    expect(text(card('Database'))).toBe('Database (pinned)')
    press(engine(), 'orders', card('Orders'))
    await settle()
    expect(text(card('Orders'))).toBe('Orders *')
    expect(card('Orders').hasAttribute('data-selected')).toBe(true)
    engine().updateNodePosition('orders', { x: 5, y: 6 })
    await settle()
    expect(card('Orders').style.transform).toContain('translate(5px,6px)')
  })

  it('stands in a file as a box of its size with its name', async () => {
    const { engine } = await mountGraph()
    await loadLargeGraphTools()
    const renderer = engine()['state'].renderer as CanvasGraphRenderer
    const { svg } = renderer.exportSvg({ scope: 'graph' })
    for (const name of ['Gateway', 'Orders', 'Database'])
      expect(svg).toContain(`>${name}<`)
  })

  it('leaves room for new nodes and keeps the known sizes', async () => {
    const { update } = await mountGraph()
    await update({
      graph: {
        nodes: [...graph.nodes, { id: 'mail', label: 'Mail service' }],
        edges: graph.edges
      }
    })
    expect(cards()).toHaveLength(4)
    expect(sizes.at(-1)).toEqual([70, 60, 80, 120])
  })

  it('ignores the size of a card whose node is gone', async () => {
    const observers: ResizeObserverCallback[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observers.push(callback)
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    cleanups.push(() => vi.unstubAllGlobals())
    const { engine } = await mountGraph()
    const target = card('Orders')
    target.append(' and more')
    engine().loadGraph({ nodes: [graph.nodes[0]!], edges: [] })
    // The card is still there until the framework draws again.
    expect(target.isConnected).toBe(true)
    for (const callback of observers)
      callback(
        [{ target, contentRect: new DOMRect(0, 0, 800, 400) }] as never,
        null as never
      )
    expect(
      engine()
        .getNodeMeasurements()
        .map(({ id }) => id)
    ).toEqual(['gateway'])
  })

  it('comes and goes', async () => {
    const { engine, update } = await mountGraph({ hasCards: false })
    expect(cards()).toHaveLength(0)
    await update({ hasCards: true })
    expect(cards()).toHaveLength(3)
    expect(engine().getTheme().pin).toBe(false)
    await update({ hasCards: false })
    expect(cards()).toHaveLength(0)
    expect(engine().getTheme().pin).toBeTruthy()
    expect(engine().snapshot().nodes[1]!.position).toEqual({ x: 300, y: 0 })
  })

  it('starts the layout when all nodes are in closed groups', async () => {
    await mountGraph({
      groups: [
        { id: 'all', label: 'All', nodeIds: ['gateway', 'orders', 'db'] }
      ],
      defaultCollapsedGroupIds: ['all']
    })
    expect(cards()).toHaveLength(0)
    expect(sizes.length).toBeGreaterThan(0)
  })

  it('starts the layout of a large graph when the camera is elsewhere', async () => {
    const nodes = Array.from({ length: 300 }, (_, i) => ({ id: i, label: 'n' }))
    await mountGraph({
      graph: { nodes, edges: [] },
      defaultViewport: { center: { x: 9000, y: 9000 }, zoom: 1 }
    })
    expect(sizes).toHaveLength(1)
    expect(sizes[0]).toEqual(nodes.map(() => 10))
  })

  it('highlights where a row leads and tells the app', async () => {
    const onRow = vi.fn()
    const { engine } = await mountGraph({ graph: tables }, onRow)
    expect(row('id').getAttribute('role')).toBe('button')
    expect(row('id').tabIndex).toBe(-1)
    press(engine(), 'raw', row('id'))
    await settle()
    expect(row('id').hasAttribute('data-selected')).toBe(true)
    expect(row('id').tabIndex).toBe(0)
    // The other rows of a selected node are tab stops too.
    expect(row('note').tabIndex).toBe(0)
    expect(row('order').hasAttribute('data-on-path')).toBe(true)
    expect(row('note').hasAttribute('data-on-path')).toBe(false)
    expect(onRow.mock.lastCall![0]).toEqual({ nodeId: 'raw', rowId: 'id' })
    expect(engine().getInteractionState().highlightedEdgeIds).toEqual(['link'])
    press(engine(), 'raw', row('id'))
    await settle()
    expect(row('id').hasAttribute('data-selected')).toBe(false)
    expect(onRow.mock.lastCall![0]).toBeNull()
  })

  it('lets the app decide with selectedRow', async () => {
    const { engine, update } = await mountGraph({
      graph: tables,
      selectedRow: { nodeId: 'raw', rowId: 'id' }
    })
    expect(row('order').hasAttribute('data-on-path')).toBe(true)
    await update({ selectedRow: null })
    expect(row('order').hasAttribute('data-on-path')).toBe(false)
    press(engine(), 'raw', row('id'))
    await settle()
    expect(row('id').hasAttribute('data-selected')).toBe(false)
  })

  it('selects a row with the keyboard', async () => {
    await mountGraph({ graph: tables })
    const key = (key: string) =>
      row('id').dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      )
    key('Enter')
    await settle()
    expect(row('order').hasAttribute('data-on-path')).toBe(true)
    key('Escape')
    await settle()
    expect(row('order').hasAttribute('data-on-path')).toBe(false)
  })
})

describe('the node slot in Vue', () => {
  it('renders only the card whose state changes', async () => {
    const notes = reactive<Record<string, string>>({})
    const drawn: unknown[] = []
    const app = createApp({
      render: () =>
        h(
          Graph,
          { ...initial },
          {
            node: ({ id }: GraphNodeContent) => {
              drawn.push(id)
              return `${id} ${notes[String(id)] ?? ''}`
            }
          }
        )
    })
    app.mount(container)
    cleanups.push(() => app.unmount())
    await settle()
    drawn.length = 0
    notes.orders = 'late'
    await nextTick()
    expect(text(card('orders'))).toBe('orders late')
    expect(drawn).toEqual(['orders'])
  })

  it('renders on a server', async () => {
    const html = await renderToString(
      createSSRApp({
        render: () => h(Graph, { graph }, { node: () => 'card' })
      })
    )
    expect(html).toContain('aria-label')
  })
})
