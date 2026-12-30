// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createApp,
  defineComponent,
  h,
  ref,
  shallowRef,
  type App,
  type Ref,
  type VNode
} from 'vue'
import {
  createConnectionsQuestion,
  createGroupsQuestion,
  findPatternInSlices
} from '@graphspotlight/analytics'
import type { GraphItem } from '@graphspotlight/engine'
import { createTreeLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphContextMenu,
  GraphControls,
  GraphDescription,
  GraphDetails,
  GraphFilter,
  GraphHiddenNote,
  GraphHistory,
  GraphLoading,
  GraphMinimap,
  GraphNeighborhood,
  GraphPanel,
  GraphAnalysis,
  GraphPathFinder,
  GraphPatternFinder,
  GraphPopover,
  GraphSearch,
  GraphTimeline,
  useGraphView,
  type GraphExpose,
  GraphGroupPicker,
  GraphStylePicker,
  type GraphFilterExpose,
  type GraphPatternFinderExpose,
  type GraphHistoryExpose,
  type GraphAnalysisExpose,
  type GraphPathFinderExpose,
  type GraphGroupPickerExpose,
  type GraphStylePickerExpose,
  type GraphPanelPosition,
  type GraphSearchExpose,
  type GraphTimelineExpose
} from '@graphspotlight/vue'

const services = {
  nodes: [
    { id: 'web', label: 'Web', position: { x: 0, y: 0 } },
    { id: 'orders', label: 'Orders', position: { x: 100, y: 0 } },
    { id: 'stock', label: 'Stock', position: { x: 200, y: 0 } }
  ],
  edges: [
    { id: 'a', source: 'web', target: 'orders' },
    { id: 'b', source: 'orders', target: 'stock' }
  ]
}
const shop = [{ id: 'shop', label: 'Shop', nodeIds: ['orders', 'stock'] }]
const tree = {
  nodes: ['root', 'left', 'right', 'leaf'].map((id) => ({ id, label: id })),
  edges: [
    ['root', 'left'],
    ['root', 'right'],
    ['left', 'leaf']
  ].map(([source, target]) => ({
    id: target!,
    source: source!,
    target: target!
  }))
}

let app: App | undefined
let container: HTMLElement
let view: Ref<GraphExpose | null>
let props: Ref<Record<string, unknown>>
let fills: unknown[]
let slot: Ref<(() => VNode[]) | undefined>

const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
async function render(
  next: Record<string, unknown>,
  children?: () => VNode[]
): Promise<void> {
  props.value = { graph: services, ...next }
  slot.value = children
  if (!app) {
    app = createApp(
      defineComponent({
        setup: () => () =>
          h(Graph, { ...props.value, ref: view } as never, {
            ...(slot.value && { default: slot.value })
          })
      })
    )
    app.mount(container)
  }
  await settle()
}
// The name of a closed group or branch ends with its number of hidden nodes.
const button = (name: string) =>
  container.querySelector<HTMLButtonElement>(
    `button[aria-label="${name}"], button[aria-label^="${name} +"]`
  )
const click = async (name: string) => {
  button(name)!.click()
  await settle()
}
const engine = () => view.value!.getEngine()!
const visible = () =>
  engine()
    .viewSnapshot()
    .nodes.map(({ label }) => label)

beforeEach(() => {
  fills = []
  // happy-dom has no Canvas. Any call and any property is fine here.
  const context: unknown = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'measureText'
          ? (text: string) => ({ width: text.length * 6 })
          : () => undefined,
      set: (_, key, value) => {
        if (key === 'fillStyle') fills.push(value)
        return true
      }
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
  container = document.createElement('div')
  document.body.append(container)
  view = shallowRef(null)
  props = shallowRef({})
  slot = shallowRef(undefined)
})
afterEach(() => {
  app?.unmount()
  app = undefined
  container.remove()
  vi.restoreAllMocks()
})

it('names the closed group in a click', async () => {
  const onNodeClick = vi.fn()
  await render({
    groups: shop,
    collapsedGroupIds: ['shop'],
    viewport: { center: { x: 0, y: 0 }, zoom: 1 },
    onNodeClick
  })
  engine().render()
  const press = (label: string) => {
    const { position } = engine()
      .viewSnapshot()
      .nodes.find((node) => node.label === label)!
    const init = {
      clientX: 300 + position!.x,
      clientY: 200 + position!.y,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      bubbles: true
    }
    const host = container.firstElementChild!
    host.dispatchEvent(new PointerEvent('pointerdown', init))
    host.dispatchEvent(new PointerEvent('pointerup', init))
    return onNodeClick.mock.lastCall![0]
  }
  expect(press('Shop').groupId).toBe('shop')
  expect(press('Web')).not.toHaveProperty('groupId')
})

it('exports the graph as SVG', async () => {
  await render({})
  engine().render()
  const image = view.value!.exportSvg({ scope: 'graph', scale: 1 })!
  expect(image.svg).toContain('<svg')
  expect(image.svg).toContain('Orders')
})

describe('controls in the slot of the graph', () => {
  it('zooms, fits and reports the camera', async () => {
    const onViewportChange = vi.fn()
    const labels = ref({ zoomIn: 'Vergrößern' })
    await render({ onViewportChange }, () => [
      h(GraphControls, { labels: labels.value }, () => h('i', 'mine'))
    ])
    const before = engine().getViewport().zoom
    await click('Vergrößern')
    expect(engine().getViewport().zoom).toBeCloseTo(before * 1.3)
    expect(onViewportChange).toHaveBeenCalledOnce()
    await click('Zoom out')
    expect(engine().getViewport().zoom).toBeCloseTo(before)
    await click('Show whole graph')
    expect(onViewportChange).toHaveBeenCalledTimes(3)

    const zoomIn = button('Vergrößern')!
    zoomIn.focus()
    labels.value = { zoomIn: 'Größer' }
    await settle()
    expect(button('Größer')).toBe(zoomIn)
    expect(document.activeElement).toBe(zoomIn)
    const group = container.querySelector('[aria-label="Graph controls"]')!
    expect(group.lastElementChild!.textContent).toBe('mine')
  })

  it('stops at the largest zoom without losing the focused button', async () => {
    await render({ defaultViewport: { zoom: 2, maxZoom: 2 } }, () => [
      h(GraphControls)
    ])
    expect(button('Zoom in')!.getAttribute('aria-disabled')).toBe('true')
    expect(button('Zoom in')!.disabled).toBe(false)
    await click('Zoom in')
    expect(engine().getViewport().zoom).toBe(2)
  })

  it('keeps one minimap and reports camera changes made in it', async () => {
    const onViewportChange = vi.fn()
    const children = () => [h(GraphMinimap, { label: 'Overview' })]
    const count = () =>
      container.querySelectorAll('[role="group"][aria-label="Overview"]').length
    await render({ onViewportChange }, children)
    expect(count()).toBe(1)
    container
      .querySelector('[aria-label="Overview navigation"]')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      )
    expect(onViewportChange).toHaveBeenCalledOnce()
    await render({ theme: { backgroundColor: '#000000' } }, children)
    expect(count()).toBe(1)
    await render({})
    expect(count()).toBe(0)
    expect(container.querySelector('canvas')).not.toBeNull()
  })

  it('tells the app when the renderer cannot show a minimap', async () => {
    const onError = vi.fn()
    const rendererFactory = () => ({
      mount: vi.fn(),
      unmount: vi.fn(),
      render: vi.fn(),
      resize: vi.fn(),
      pick: vi.fn(() => null),
      destroy: vi.fn()
    })
    await render({ onError, rendererFactory, groups: shop }, () => [
      h(GraphMinimap)
    ])
    const messages = onError.mock.calls.map(([error]) => String(error))
    expect(messages).toHaveLength(2)
    expect(messages.join()).toContain('GraphMinimap needs')
    expect(messages.join()).toContain('Drawing groups')
  })

  it('gives own components the view and never sits in an image', async () => {
    let inner: GraphExpose | null = null
    const Probe = defineComponent(() => {
      inner = useGraphView()
      const position: GraphPanelPosition = 'top-right'
      return () => h(GraphPanel, { position, class: 'mine' }, () => 'Hi')
    })
    await render({ itemList: false }, () => [h(Probe)])
    expect(inner!.engine).toBe(engine())
    const panel = container.querySelector<HTMLElement>('.mine')!
    expect(panel.textContent).toBe('Hi')
    expect(panel.style.right).toBe('12px')
    expect(container.firstElementChild!.getAttribute('role')).toBe('group')
  })

  it('works outside the graph with a view kept in a deep ref', async () => {
    const outside = ref<GraphExpose | null>(null)
    const onViewportChange = vi.fn()
    app = createApp(
      defineComponent({
        setup: () => () => [
          h(Graph, {
            graph: services,
            onReady: (ready: GraphExpose) => (outside.value = ready),
            onViewportChange
          }),
          h(GraphControls, { view: outside.value as GraphExpose | null })
        ]
      })
    )
    app.mount(container)
    await settle()
    const before = outside.value!.getViewport()!.zoom
    await click('Zoom in')
    expect(outside.value!.getViewport()!.zoom).toBeGreaterThan(before)
    expect(onViewportChange).toHaveBeenCalledOnce()
  })
})

describe('groups as a prop', () => {
  it('arranges late groups, and all nodes on request', async () => {
    const places = () =>
      engine()
        .snapshot()
        .nodes.map(({ position }) => position)
    const loose = {
      ...services,
      nodes: services.nodes.map(({ id, label }) => ({ id, label }))
    }
    await render({ graph: loose })
    await vi.waitFor(() => expect(places()).not.toContain(undefined))
    const before = places()
    await render({ graph: loose, groups: shop })
    await vi.waitFor(() => expect(places()).not.toEqual(before))

    const stacked = {
      ...services,
      nodes: services.nodes.map((node) => ({
        ...node,
        position: { x: 0, y: 0 }
      }))
    }
    await render({ graph: stacked })
    await render({ graph: stacked, groups: shop })
    expect(new Set(places().map((point) => point!.x)).size).toBe(1)
    expect(await view.value!.runLayout()).not.toBeNull()
    expect(new Set(places().map((point) => point!.x)).size).toBeGreaterThan(1)
  })

  it('closes and opens a group and keeps the keyboard focus', async () => {
    const changed = vi.fn()
    await render({ groups: shop, 'onUpdate:collapsedGroupIds': changed })
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
    button('Shop')!.focus()
    await click('Shop')
    expect(changed).toHaveBeenLastCalledWith(['shop'])
    expect(visible()).toEqual(['Web', 'Shop'])
    expect(document.activeElement).toBe(button('Shop'))
    expect(button('Shop')!.getAttribute('aria-expanded')).toBe('false')
    expect(button('Shop')!.textContent).toBe('+2')
    expect(button('Shop')!.getAttribute('aria-label')).toBe('Shop +2')
    await click('Shop')
    expect(changed).toHaveBeenLastCalledWith([])
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
  })

  it('only proposes a change when the app controls the closed groups', async () => {
    const changed = vi.fn()
    const own = { groups: shop, 'onUpdate:collapsedGroupIds': changed }
    await render({ ...own, collapsedGroupIds: [] })
    await click('Shop')
    expect(changed.mock.calls).toEqual([[['shop']]])
    expect(visible()).toHaveLength(3)
    await render({ ...own, collapsedGroupIds: ['shop', 'gone'] })
    expect(visible()).toEqual(['Web', 'Shop'])
  })

  it('follows arrays that the app changes in place', async () => {
    const closed = ref<string[]>([])
    const groups = ref(shop.map((group) => ({ ...group })))
    await render({ groups: groups.value, collapsedGroupIds: closed.value })
    closed.value.push('shop')
    await settle()
    expect(visible()).toEqual(['Web', 'Shop'])
    groups.value[0]!.nodeIds = ['stock']
    await settle()
    expect(visible()).toEqual(['Web', 'Orders', 'Shop'])
  })

  it('does not refresh the view for equal inline groups', async () => {
    const inline = () => shop.map((group) => ({ ...group }))
    await render({ groups: inline() })
    const refresh = vi.spyOn(engine(), 'setViewGroups')
    await render({ groups: inline() })
    expect(refresh).not.toHaveBeenCalled()
    await render({ groups: [{ ...inline()[0]!, nodeIds: ['stock'] }] })
    expect(refresh).toHaveBeenCalledOnce()
    await render({})
    expect(button('Shop')).toBeNull()
  })

  it('takes a new graph and its groups together', async () => {
    const onError = vi.fn()
    await render({ onError, groups: shop, defaultCollapsedGroupIds: ['shop'] })
    await render({
      onError,
      graph: tree,
      groups: [{ id: 'ends', label: 'Ends', nodeIds: ['right', 'leaf'] }]
    })
    expect(visible()).toEqual(['root', 'left', 'right', 'leaf'])
    // The button comes with the layout, which takes longer on a busy computer.
    await vi.waitFor(() => expect(button('Ends')).not.toBeNull())
    expect(onError).not.toHaveBeenCalled()
  })

  it('follows the boxes and buttons after mounting', async () => {
    await render({ groups: shop })
    expect(button('Shop')).not.toBeNull()
    await render({ groups: shop, collapseControls: false })
    expect(button('Shop')).toBeNull()
    await render({ groups: shop, collapseControls: true })
    expect(button('Shop')).not.toBeNull()

    await render({ groups: shop, groupBackground: { fill: '#123456' } })
    expect(fills).toContain('#123456')
  })

  it('leaves the buttons out on request', async () => {
    await render({ groups: shop, collapseControls: false })
    expect(button('Shop')).toBeNull()
  })
})

describe('collapsible trees', () => {
  it('hides a branch, arranges the rest and keeps the pressed node in place', async () => {
    const changed = vi.fn()
    await render({
      graph: tree,
      layout: createTreeLayout(),
      collapsible: true,
      defaultCollapsedNodeIds: ['left'],
      'onUpdate:collapsedNodeIds': changed
    })
    expect(visible()).toEqual(['root', 'left', 'right'])
    expect(button('left')!.textContent).toBe('+1')
    expect(button('left')!.getAttribute('aria-label')).toBe('left +1')
    expect(button('right')).toBeNull()
    const onScreen = () => {
      const { center, zoom } = engine().getViewport()
      const { position } = engine()
        .viewSnapshot()
        .nodes.find(({ id }) => id === 'left')!
      return [(position!.x - center.x) * zoom, (position!.y - center.y) * zoom]
    }
    const before = onScreen()
    await click('left')
    expect(changed).toHaveBeenLastCalledWith([])
    expect(visible()).toEqual(['root', 'left', 'right', 'leaf'])
    const after = onScreen()
    expect(after[0]).toBeCloseTo(before[0]!)
    expect(after[1]).toBeCloseTo(before[1]!)
    expect(
      engine()
        .snapshot()
        .nodes.every((node) => node.position)
    ).toBe(true)
    await click('root')
    expect(visible()).toEqual(['root'])
    expect(button('root')!.textContent).toBe('+3')
  })

  it('combines with own filters', async () => {
    await render({
      graph: tree,
      collapsible: true,
      collapsedNodeIds: ['left'],
      viewFilters: [
        {
          id: 'own',
          kind: 'node-filter',
          predicate: ({ id }: { id: unknown }) => id !== 'right'
        }
      ]
    })
    expect(visible()).toEqual(['root', 'left'])
  })
})

describe('timeline', () => {
  const years: Record<string, number> = { web: 2001, orders: 2003, stock: 2005 }
  const nodeTime = ({ id }: { id: unknown }) => years[String(id)]
  const text = () =>
    container.querySelector('[type="range"]')?.getAttribute('aria-valuetext')

  it('shows the graph at one moment and all of it once removed', async () => {
    const timeline = shallowRef<GraphTimelineExpose | null>(null)
    const onTimeChange = vi.fn()
    const onPlayingChange = vi.fn()
    await render({}, () => [
      h(GraphTimeline, {
        ref: timeline,
        nodeTime,
        onTimeChange,
        onPlayingChange
      })
    ])
    expect(text()).toBe('2005')
    expect(timeline.value!.isPlaying()).toBe(false)
    const group = container.querySelector<HTMLElement>('[aria-label=Timeline]')!
    expect(group.parentElement!.style.position).toBe('absolute')

    timeline.value!.setTime(2003)
    expect(timeline.value!.getTime()).toBe(2003)
    expect(onTimeChange.mock.calls).toEqual([[2003]])
    expect(text()).toBe('2003')
    expect(visible()).toEqual(['Web', 'Orders'])
    timeline.value!.play()
    timeline.value!.pause()
    expect(onPlayingChange.mock.calls).toEqual([[true], [false]])

    await render({})
    expect(text()).toBeUndefined()
    expect(visible()).toHaveLength(3)
  })

  it('takes new props in place', async () => {
    const own = (labels: object) => () => [
      h(GraphTimeline, { nodeTime, labels, defaultTime: 2001 })
    ]
    await render({}, own({ time: 'Jahr' }))
    const slider = container.querySelector('[aria-label="Jahr"]')
    expect(slider).not.toBeNull()
    await render({}, own({ time: 'Year' }))
    expect(container.querySelector('[aria-label="Year"]')).toBe(slider)
    expect(text()).toBe('2001')
  })

  it('reports a wrong time through the graph', async () => {
    const onError = vi.fn()
    await render({ onError }, () => [
      h(GraphTimeline, { nodeTime: () => Number.NaN })
    ])
    expect(String(onError.mock.calls[0]![0])).toContain('not a valid number')
    expect(text()).toBeNull()
  })

  it('stays where it is put outside the graph and outlives the engine', async () => {
    const outside = shallowRef<GraphExpose | null>(null)
    const hasGraph = ref(true)
    app = createApp(
      defineComponent({
        setup: () => () => [
          hasGraph.value &&
            h(Graph, {
              graph: services,
              onReady: (ready: GraphExpose) => (outside.value = ready)
            }),
          h(GraphTimeline, { view: outside.value, nodeTime, class: 'mine' })
        ]
      })
    )
    app.mount(container)
    await settle()
    const mine = container.querySelector<HTMLElement>('.mine')!
    expect(mine.style.position).toBe('')
    expect(text()).toBe('2005')
    hasGraph.value = false
    await settle()
    expect(text()).toBeUndefined()
    expect(mine.firstElementChild!.getAttribute('style')).toContain('none')
  })
})

it('keeps a new node out of the box of a group it is not in', async () => {
  const props = {
    groups: shop,
    layout: null,
    graphUpdatePolicy: 'preserve'
  }
  await render(props)
  await render({
    ...props,
    graph: {
      nodes: [...services.nodes, { id: 'mail', label: 'Mail' }],
      edges: [
        ...services.edges,
        { id: 'c', source: 'stock', target: 'mail', directed: false }
      ]
    }
  })
  const { x, y } = engine()
    .viewSnapshot()
    .nodes.find(({ id }) => id === 'mail')!.position!
  expect(x > 40 && x < 260 && y > -72 && y < 60).toBe(false)
})

describe('search, filter, details and menu', () => {
  beforeEach(() => {
    // Animations end at once.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-motion')
    }))
  })
  afterEach(() => vi.unstubAllGlobals())
  const field = () =>
    container.querySelector<HTMLInputElement>('[role="combobox"]')!
  const find = async (text: string) => {
    field().value = text
    field().dispatchEvent(new Event('input', { bubbles: true }))
    field().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    await settle()
  }

  it('finds a node, reports it and shows own details', async () => {
    const search = shallowRef<GraphSearchExpose | null>(null)
    const onResult = vi.fn()
    const onSelectionChange = vi.fn()
    await render({ onSelectionChange }, () => [
      h(GraphSearch, { ref: search, onResult }),
      h(GraphDetails, null, {
        default: ({ item }: { item: GraphItem }) =>
          item.type === 'node' ? `About ${item.node.id}` : ''
      })
    ])
    search.value!.focus()
    expect(document.activeElement).toBe(field())
    await find('stock')
    expect(onResult).toHaveBeenCalledOnce()
    expect(onSelectionChange.mock.lastCall![0]).toMatchObject({
      selectedNodeIds: ['stock']
    })
    expect(view.value!.getViewport().center).toEqual({ x: 200, y: 0 })
    const panel = container.querySelector('[role="region"][aria-label="Stock"]')
    expect(panel!.textContent).toContain('About stock')
  })

  it('filters from outside and shows everything once removed', async () => {
    const filter = shallowRef<GraphFilterExpose | null>(null)
    const onHiddenChange = vi.fn()
    await render({}, () => [
      h(GraphFilter, {
        ref: filter,
        facets: [{ label: 'Service', nodeValue: ({ id }) => id }],
        defaultHidden: { Service: ['web'] },
        onHiddenChange
      })
    ])
    expect(visible()).toEqual(['Orders', 'Stock'])
    filter.value!.setHidden({ Service: ['stock'] })
    expect(visible()).toEqual(['Web', 'Orders'])
    expect(filter.value!.getHidden()).toEqual({ Service: ['stock'] })
    expect(onHiddenChange.mock.calls).toEqual([[{ Service: ['stock'] }]])
    await render({})
    expect(visible()).toHaveLength(3)
  })

  it('limits a range, hides items and colors by a field', async () => {
    const filter = shallowRef<GraphFilterExpose | null>(null)
    const picker = shallowRef<GraphStylePickerExpose | null>(null)
    const onRangesChange = vi.fn()
    const onChoiceChange = vi.fn()
    const onHiddenItemsChange = vi.fn()
    await render({}, () => [
      h(GraphFilter, {
        ref: filter,
        facets: [
          { label: 'Letters', range: true, nodeValue: ({ id }) => id.length }
        ],
        defaultRanges: { Letters: [4, null] },
        onRangesChange
      }),
      h(GraphStylePicker, {
        ref: picker,
        fields: [{ label: 'Name', nodeValue: ({ id }) => id }],
        onChoiceChange
      }),
      h(GraphHiddenNote, { onHiddenItemsChange })
    ])
    expect(visible()).toEqual(['Orders', 'Stock'])
    filter.value!.setRanges({ Letters: [6, null] })
    expect(visible()).toEqual(['Orders'])
    expect(filter.value!.getRanges()).toEqual({ Letters: [6, null] })
    expect(onRangesChange).toHaveBeenCalledOnce()
    filter.value!.setRanges({})
    picker.value!.setChoice({ colorBy: 'Name' })
    expect(picker.value!.getChoice()).toEqual({ colorBy: 'Name', sizeBy: null })
    expect(onChoiceChange).toHaveBeenCalledOnce()
    const engine = view.value!.engine!
    engine.showOnlyItems({ nodeIds: ['web'] })
    expect(visible()).toEqual(['Web'])
    expect(onHiddenItemsChange).toHaveBeenCalledOnce()
    expect(container.textContent).toContain('2 hidden')
  })

  it('groups by a field and gives the graph back', async () => {
    const picker = shallowRef<GraphGroupPickerExpose | null>(null)
    const onGroupingChange = vi.fn()
    await render({}, () => [
      h(GraphGroupPicker, {
        ref: picker,
        fields: [{ label: 'Name', nodeValue: ({ id }) => id }],
        defaultGrouping: { groupBy: ['Name'] },
        onGroupingChange
      })
    ])
    const groups = () =>
      view.value!.engine!.getViewConfiguration().grouping?.groups ?? []
    expect(groups()).toHaveLength(3)
    picker.value!.setGrouping({ groupBy: [] })
    await vi.waitFor(() => expect(groups()).toHaveLength(0))
    expect(picker.value!.getGrouping().groupBy).toEqual([])
    expect(onGroupingChange).toHaveBeenCalledOnce()
    await render({})
  })

  it('shows the neighborhood of a node and gives the graph back', async () => {
    const onError = vi.fn()
    const around = (options: Record<string, unknown>) => () => [
      h(GraphNeighborhood, { nodeId: null, ...options })
    ]
    await render({ onError }, around({}))
    const before = view.value!.getViewport()
    await render({ onError }, around({ nodeId: 'web' }))
    expect(visible()).toEqual(['Web', 'Orders'])
    await render({ onError }, around({ nodeId: 'web', steps: -1 }))
    expect(onError).toHaveBeenCalledOnce()
    await render({ onError }, around({ nodeId: 'web', others: 'fade' }))
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
    await render({ onError }, around({ nodeId: 'web', steps: 2 }))
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
    await render({ onError }, around({}))
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(view.value!.getViewport()).toEqual(before)
  })

  it('finds paths, goes back and describes the graph', async () => {
    const finder = shallowRef<GraphPathFinderExpose | null>(null)
    const history = shallowRef<GraphHistoryExpose | null>(null)
    const onPathChange = vi.fn()
    const onHistoryChange = vi.fn()
    const onFocusChange = vi.fn()
    const parts = (nodeId: string | null) => () => [
      h(GraphPathFinder, { ref: finder, onPathChange }),
      h(GraphHistory, { ref: history, onHistoryChange }),
      h(GraphNeighborhood, { nodeId, onFocusChange }),
      h(GraphDescription, {
        text: ({ nodeCount }: { nodeCount: number }) => `${nodeCount} services`
      })
    ]
    await render({}, parts(null))
    finder.value!.open({ sourceId: 'web', targetId: 'stock' })
    // The search for paths loads on demand, which takes longer on a busy machine.
    await vi.waitFor(() => expect(onPathChange).toHaveBeenCalled(), 5000)
    expect(onPathChange.mock.lastCall![0].path.nodeIds).toEqual([
      'web',
      'orders',
      'stock'
    ])
    finder.value!.close()
    await settle()
    history.value!.clear()
    await settle()
    await render({}, parts('web'))
    expect(visible()).toEqual(['Web', 'Orders'])
    await new Promise((resolve) => setTimeout(resolve, 650))
    const describing = () =>
      document.getElementById(
        container
          .querySelector('[aria-label="Graph visualization"]')!
          .getAttribute('aria-describedby')!
      )!.textContent
    expect(describing()).toBe('2 services')
    expect(history.value!.getState()!.steps.map(({ name }) => name)).toEqual([
      'Start',
      'Focused on Web'
    ])
    expect(history.value!.back()).toBe(true)
    expect(visible()).toHaveLength(3)
    expect(onFocusChange.mock.lastCall![0]).toMatchObject({ nodeId: null })
    expect(onHistoryChange.mock.lastCall![0].current).toBe(0)
    await render({ description: false })
    expect(container.querySelector('[id^="graphspotlight-desc"]')).toBeNull()
  })

  it('finds more places and closes the search', async () => {
    const finder = shallowRef<GraphPatternFinderExpose | null>(null)
    const onMatchChange = vi.fn()
    await render({}, () => [
      h(GraphPatternFinder, {
        ref: finder,
        find: findPatternInSlices,
        onMatchChange
      })
    ])
    finder.value!.open({ nodeIds: ['web', 'orders'] })
    await vi.waitFor(() => expect(onMatchChange).toHaveBeenCalled(), 5000)
    expect(onMatchChange.mock.lastCall![0]).toMatchObject({
      nodeIds: ['web', 'orders'],
      matches: [
        { nodeIds: ['web', 'orders'], edgeIds: ['a'] },
        { nodeIds: ['orders', 'stock'], edgeIds: ['b'] }
      ],
      status: 'complete'
    })
    finder.value!.close()
    expect(onMatchChange.mock.lastCall![0]).toBeNull()
  })

  it('answers questions and reports each answer', async () => {
    const analysis = shallowRef<GraphAnalysisExpose | null>(null)
    const onAnswerChange = vi.fn()
    await render({}, () => [
      h(GraphAnalysis, {
        ref: analysis,
        questions: [
          createConnectionsQuestion(),
          createGroupsQuestion({ label: 'Teams' })
        ],
        defaultQuestion: 'connections',
        onAnswerChange
      })
    ])
    await vi.waitFor(() => expect(onAnswerChange).toHaveBeenCalled(), 5000)
    expect(analysis.value!.getQuestion()).toBe('connections')
    expect(container.querySelector('li')!.textContent).toBe('Orders2')
    analysis.value!.ask(null)
    expect(onAnswerChange.mock.lastCall![0]).toEqual({
      questionId: null,
      answer: null
    })
    expect(container.querySelector('li')).toBeNull()
  })

  it('shows slot content in a popover and reports that it closed', async () => {
    const onClose = vi.fn()
    const onItemChange = vi.fn()
    const parts = (options: Record<string, unknown>) => () => [
      h(GraphLoading, null, () => 'One moment'),
      h(
        GraphPopover,
        { onClose, onItemChange, ...options },
        { default: ({ item }: { item: GraphItem }) => `Kind: ${item.type}` }
      )
    ]
    await render({}, parts({}))
    expect(onItemChange).not.toHaveBeenCalled()
    await render({}, parts({ nodeId: 'orders' }))
    const popover = document.querySelector(
      '[role="region"][aria-label="Orders"]'
    )!
    expect(popover.textContent).toContain('Kind: node')
    popover.querySelector('button')!.click()
    expect(onClose).toHaveBeenCalledOnce()
    expect(onItemChange).toHaveBeenLastCalledWith(null)
    await render({}, parts({ edgeId: 'b' }))
    expect(popover.textContent).toContain('edge')
  })

  it('opens a menu with the latest entries', async () => {
    const chosen: string[] = []
    const menu = (label: string) => () => [
      h(GraphContextMenu, {
        items: () => [{ label, onSelect: () => chosen.push(label) }]
      })
    ]
    await render({}, menu('Old'))
    await render({}, menu('New'))
    container
      .querySelector('canvas')!
      .dispatchEvent(
        new PointerEvent('contextmenu', { bubbles: true, cancelable: true })
      )
    const entries = document.querySelectorAll<HTMLElement>('[role="menuitem"]')
    expect(entries).toHaveLength(1)
    entries[0]!.click()
    expect(chosen).toEqual(['New'])
  })
})
