// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createHierarchicalLayout,
  createTreeLayout
} from '@graphspotlight/layouts'
import {
  OnDemandCanvasGraphRenderer,
  type SlimCanvasGraphRenderer
} from '@graphspotlight/renderer'
import {
  Graph,
  GraphControls,
  GraphMinimap,
  GraphPanel,
  SlimGraph,
  useGraphView,
  type GraphProps,
  type GraphRef
} from '@graphspotlight/react'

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

let root: Root
let container: HTMLElement
const ref = React.createRef<GraphRef>()
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60))
  })
async function render(
  props: Partial<GraphProps>,
  component: typeof Graph = Graph
) {
  await act(async () =>
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(component, { graph: services, ref, ...props })
      )
    )
  )
  await settle()
}
// The name of a closed group or branch ends with its number of hidden nodes.
const button = (name: string) =>
  container.querySelector<HTMLButtonElement>(
    `button[aria-label="${name}"], button[aria-label^="${name} +"]`
  )
const click = async (name: string) => {
  await act(async () => button(name)!.click())
  await settle()
}
const visible = () =>
  ref
    .current!.getEngine()!
    .viewSnapshot()
    .nodes.map(({ label }) => label)

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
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
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('controls inside the graph', () => {
  it('zooms, fits and reports the camera', async () => {
    const onViewportChange = vi.fn()
    await render({
      onViewportChange,
      children: React.createElement(GraphControls, {
        labels: { zoomIn: 'Vergrößern' }
      })
    })
    const before = ref.current!.getViewport()!.zoom
    await click('Vergrößern')
    expect(ref.current!.getViewport()!.zoom).toBeCloseTo(before * 1.3)
    expect(onViewportChange).toHaveBeenCalledOnce()
    await click('Zoom out')
    expect(ref.current!.getViewport()!.zoom).toBeCloseTo(before)
    await click('Show whole graph')
    expect(onViewportChange).toHaveBeenCalledTimes(3)
  })

  it('moves the selected node without a drag', async () => {
    const onSelectionChange = vi.fn()
    await render({
      defaultSelection: { selectedNodeIds: ['web'] },
      onSelectionChange,
      children: React.createElement(GraphControls, {
        showMove: true,
        labels: { move: 'Verschieben', moved: ({ x }) => `${x} nach rechts` }
      })
    })
    const move = button('Verschieben')!
    const web = () => ref.current!.getEngine()!.store.getNode('web')!.position!
    const before = web()
    expect(move.getAttribute('aria-disabled')).toBeNull()
    await click('Verschieben')
    expect(move.getAttribute('aria-pressed')).toBe('true')
    await act(async () => {
      move.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      )
    })
    expect(web().x).toBeGreaterThan(before.x)
    expect(container.querySelector('[role=status]')!.textContent).toMatch(
      /^\d+ nach rechts$/
    )
    const canvas = container.querySelector('canvas')!
    await act(async () => {
      for (const type of ['pointerdown', 'pointerup'])
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            isPrimary: true,
            clientX: 300,
            clientY: 200
          })
        )
    })
    await settle()
    const { center } = ref.current!.getViewport()!
    expect(web().x).toBeCloseTo(center.x)
    expect(web().y).toBeCloseTo(center.y)
    expect(move.getAttribute('aria-pressed')).toBe('false')
    expect(onSelectionChange).not.toHaveBeenCalled()
    await render({ children: React.createElement(GraphControls) })
    expect(button('Verschieben')).toBeNull()
  })

  it('shows the graph with its controls in full screen', async () => {
    const page = document as unknown as Record<string, unknown>
    const show = (element: Element | null) => {
      page.fullscreenElement = element
      document.dispatchEvent(new Event('fullscreenchange'))
    }
    page.fullscreenEnabled = false
    page.exitFullscreen = async () => show(null)
    const request = vi.fn(async function (this: Element) {
      show(this)
    })
    HTMLElement.prototype.requestFullscreen = request
    const children = React.createElement(GraphControls, {
      showFullScreen: true,
      labels: { fullScreen: 'Vollbild' }
    })
    // An iPhone, for example.
    await render({ children })
    expect(button('Vollbild')).toBeNull()
    await render({ children: null })

    page.fullscreenEnabled = true
    // The graph itself is transparent.
    container.style.background = 'rgb(250, 250, 255)'
    await render({ children })
    await click('Vollbild')
    const shown = document.fullscreenElement as HTMLElement
    expect(shown.contains(container.querySelector('canvas'))).toBe(true)
    expect(shown.contains(button('Vollbild'))).toBe(true)
    expect(shown.style.background).toBe('rgb(250, 250, 255)')
    expect(button('Vollbild')!.getAttribute('aria-pressed')).toBe('true')
    await click('Vollbild')
    expect(document.fullscreenElement).toBeNull()
    expect(shown.style.background).toBe('')
    expect(button('Vollbild')!.getAttribute('aria-pressed')).toBe('false')

    // A graph that goes away does not leave an empty screen behind.
    await click('Vollbild')
    await render({ children: null })
    expect(document.fullscreenElement).toBeNull()

    // Not allowed inside a frame.
    request.mockRejectedValueOnce(new TypeError('Not allowed'))
    await render({ children })
    await click('Vollbild')
    expect(button('Vollbild')!.getAttribute('aria-pressed')).toBe('false')
  })

  it('stops at the largest zoom without losing the focused button', async () => {
    await render({
      defaultViewport: { zoom: 2, maxZoom: 2 },
      children: React.createElement(GraphControls)
    })
    expect(button('Zoom in')!.getAttribute('aria-disabled')).toBe('true')
    expect(button('Zoom in')!.disabled).toBe(false)
    await click('Zoom in')
    expect(ref.current!.getViewport()!.zoom).toBe(2)
  })

  it('shows one minimap that survives a new engine', async () => {
    const children = React.createElement(GraphMinimap, { label: 'Overview' })
    const count = () =>
      container.querySelectorAll('[role="group"][aria-label="Overview"]').length
    await render({ children })
    expect(count()).toBe(1)
    expect(button('Overview: zoom in')).toBeNull()
    await render({ children, theme: { backgroundColor: '#000000' } })
    expect(count()).toBe(1)
    await render({})
    expect(count()).toBe(0)
  })

  it('shows two minimaps of one graph', async () => {
    const maps = (...labels: string[]) =>
      labels.map((label) =>
        React.createElement(GraphMinimap, { key: label, label })
      )
    const names = () =>
      [...container.querySelectorAll('[data-graphora-minimap]')].map((map) =>
        map.getAttribute('aria-label')
      )
    await render({ children: maps('One', 'Two') })
    expect(names()).toEqual(['One', 'Two'])
    await render({ children: maps('Two', 'Three') })
    expect(names()).toEqual(['Two', 'Three'])
  })

  it('reports camera changes made in the minimap', async () => {
    const onViewportChange = vi.fn()
    await render({
      onViewportChange,
      children: React.createElement(GraphMinimap, { label: 'Overview' })
    })
    await act(async () => {
      container
        .querySelector('[aria-label="Overview navigation"]')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        )
    })
    expect(onViewportChange).toHaveBeenCalledOnce()
  })

  it('tells the app when the renderer cannot show a minimap', async () => {
    const onError = vi.fn()
    await render({
      onError,
      rendererFactory: () =>
        ({
          mount: vi.fn(),
          unmount: vi.fn(),
          render: vi.fn(),
          resize: vi.fn(),
          pick: vi.fn(() => null),
          destroy: vi.fn()
        }) as never,
      children: React.createElement(GraphMinimap)
    })
    expect(String(onError.mock.calls[0]![0])).toContain('GraphMinimap needs')
  })

  it('gives own controls the current view and never sits in an image', async () => {
    const seen: (GraphRef | null)[] = []
    const Probe = () => {
      const view = useGraphView()
      seen.push(view)
      return React.createElement(GraphPanel, { className: 'mine' }, 'Hi')
    }
    await render({ itemList: false, children: React.createElement(Probe) })
    expect(seen.at(-1)!.getEngine()).toBe(ref.current!.getEngine())
    expect(container.querySelector('.mine')!.textContent).toBe('Hi')
    expect(container.firstElementChild!.getAttribute('role')).toBe('group')
  })

  it('ends the hover of a node when the pointer jumps onto a panel', async () => {
    const onHoverChange = vi.fn()
    await render({
      onHoverChange,
      children: React.createElement(GraphPanel, { className: 'mine' }, 'Hi')
    })
    const engine = ref.current!.getEngine()!
    const { center, zoom, width, height } = engine.getViewport()
    const { left, top } = container.firstElementChild!.getBoundingClientRect()
    const move = (target: Element) =>
      act(async () => {
        target.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerType: 'mouse',
            clientX: left + width / 2 - center.x * zoom,
            clientY: top + height / 2 - center.y * zoom
          })
        )
      })
    await move(container.querySelector('canvas')!)
    expect(engine.getInteractionState().hoveredNodeId).toBe('web')
    await move(container.querySelector('.mine')!)
    expect(engine.getInteractionState().hoveredNodeId).toBeNull()
    expect(onHoverChange).toHaveBeenLastCalledWith(null)
  })
})

describe('groups as a prop', () => {
  it('closes and opens a group and keeps the keyboard focus', async () => {
    const onCollapsedGroupsChange = vi.fn()
    await render({ groups: shop, onCollapsedGroupsChange })
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
    button('Shop')!.focus()
    await click('Shop')
    expect(onCollapsedGroupsChange).toHaveBeenLastCalledWith(['shop'])
    expect(visible()).toEqual(['Web', 'Shop'])
    expect(document.activeElement).toBe(button('Shop'))
    expect(button('Shop')!.getAttribute('aria-expanded')).toBe('false')
    expect(button('Shop')!.textContent).toBe('+2')
    expect(button('Shop')!.getAttribute('aria-label')).toBe('Shop +2')
    await click('Shop')
    expect(onCollapsedGroupsChange).toHaveBeenLastCalledWith([])
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
  })

  it('tells how many nodes a filter leaves in a closed group', async () => {
    const props = { groups: shop, defaultCollapsedGroupIds: ['shop'] }
    await render({
      ...props,
      viewFilters: [
        {
          id: 'orders',
          kind: 'node-filter',
          predicate: ({ label }) => label !== 'Stock'
        }
      ]
    })
    expect(button('Shop')!.textContent).toBe('+1/2')
    await render(props)
    expect(button('Shop')!.textContent).toBe('+2')
  })

  describe('with a hierarchical layout', () => {
    const steps = ['a', 'b', 'c', 'd', 'e', 'f']
    const process = {
      nodes: steps.map((id) => ({ id })),
      edges: steps.slice(1).map((target, index) => ({
        id: target,
        source: steps[index]!,
        target,
        directed: true
      }))
    }
    const teams = [
      { id: 'one', label: 'One', nodeIds: ['a', 'c'] },
      { id: 'two', label: 'Two', nodeIds: ['b', 'd'] },
      { id: 'three', label: 'Three', nodeIds: ['e'] }
    ]
    const layout = createHierarchicalLayout({ direction: 'LR' })
    /** Overlaps of the boxes with each other and with foreign nodes. */
    const overlaps = () => {
      const { nodes, groups } = ref.current!.getEngine()!.viewSnapshot()
      const box = (keys: readonly string[], room: number) => {
        const points = nodes
          .filter(({ key }) => keys.includes(key))
          .map(({ position }) => position!)
        const x = points.map((point) => point.x)
        const y = points.map((point) => point.y)
        return {
          left: Math.min(...x) - room,
          right: Math.max(...x) + room,
          top: Math.min(...y) - room,
          bottom: Math.max(...y) + room
        }
      }
      const open = groups!.filter(({ collapsed }) => !collapsed)
      const boxes = [
        // The default radius of a node is 16, the default padding is 28.
        ...open.map(({ visibleNodeKeys }) => box(visibleNodeKeys, 16 + 28)),
        ...nodes
          .filter(
            ({ key }) =>
              !open.some((group) => group.visibleNodeKeys.includes(key))
          )
          .map(({ key }) => box([key], 16))
      ]
      return boxes.flatMap((a, index) =>
        boxes
          .slice(index + 1)
          .filter(
            (b) =>
              a.left < b.right &&
              b.left < a.right &&
              a.top < b.bottom &&
              b.top < a.bottom
          )
      ).length
    }

    it('keeps open groups apart without any option', async () => {
      await render({ graph: process, groups: teams, layout })
      expect(visible()).toHaveLength(6)
      expect(overlaps()).toBe(0)
    })

    it('arranges groups that are switched on after the first load', async () => {
      for (const own of [layout, undefined]) {
        await render({ graph: process, layout: own })
        await render({ graph: process, layout: own, groups: teams })
        expect(overlaps()).toBe(0)
        await render({ graph: process, layout: own })
      }
    })

    it('does not move nodes that the app has placed', async () => {
      const placed = {
        ...process,
        nodes: steps.map((id, x) => ({ id, position: { x: x * 9, y: 0 } }))
      }
      const places = () =>
        ref
          .current!.getEngine()!
          .snapshot()
          .nodes.map(({ position }) => position!.x)
      await render({ graph: placed })
      await render({ graph: placed, groups: teams })
      expect(places()).toEqual([0, 9, 18, 27, 36, 45])
      await render({ graph: placed, groups: teams, layout: null })
      await act(async () => {
        expect(await ref.current!.runLayout()).toBeNull()
      })
      expect(places()).toEqual([0, 9, 18, 27, 36, 45])
    })

    it('runs the automatic layout on request', async () => {
      const stacked = {
        ...process,
        nodes: steps.map((id) => ({ id, position: { x: 0, y: 0 } }))
      }
      await render({ graph: stacked, groups: teams })
      expect(overlaps()).toBeGreaterThan(0)
      await act(async () => {
        expect(await ref.current!.runLayout()).not.toBeNull()
      })
      expect(overlaps()).toBe(0)
      // A second request replaces the first one.
      await act(async () => {
        const first = ref.current!.runLayout().catch(() => null)
        await Promise.all([first, ref.current!.runLayout()])
      })
      expect(overlaps()).toBe(0)
    })

    it('makes room again when an old group opens in a newer picture', async () => {
      await render({
        graph: process,
        groups: teams,
        layout,
        defaultCollapsedGroupIds: ['three']
      })
      const lifecycle = vi.fn()
      ref.current!.getEngine()!.onAnyLifecycle(({ type }) => {
        if (type === 'layout:completed') lifecycle()
      })
      // Closing keeps the picture, and so does opening the group again.
      await click('One')
      await click('One')
      expect(lifecycle).not.toHaveBeenCalled()
      await click('One')
      // This layout places the closed group as one node.
      await click('Three')
      expect(lifecycle).toHaveBeenCalledTimes(1)
      expect(overlaps()).toBe(0)
      await click('One')
      expect(lifecycle).toHaveBeenCalledTimes(2)
      expect(overlaps()).toBe(0)
    })
  })

  describe('with the automatic layout', () => {
    const teams = [0, 1, 2, 3].map((team) => ({
      id: `team${team}`,
      label: `Team ${team}`,
      nodeIds: Array.from({ length: 12 }, (_, i) => `${team}-${i}`)
    }))
    const company = {
      nodes: teams.flatMap(({ nodeIds }) => nodeIds.map((id) => ({ id }))),
      edges: Array.from({ length: 48 }, (_, i) => ({
        id: i,
        source: `${i % 4}-${i % 12}`,
        target: `${(i * 7 + 1) % 4}-${(i * 5 + 3) % 12}`
      }))
    }
    const props = {
      graph: company,
      groups: teams,
      defaultCollapsedGroupIds: teams.map(({ id }) => id)
    }
    const picture = () =>
      Object.fromEntries(
        ref
          .current!.getEngine()!
          .viewSnapshot()
          .nodes.map(({ key, position }) => [key, position])
      )

    it('brings the overview back once all groups are closed again', async () => {
      await render(props)
      const overview = picture()
      const zoom = ref.current!.getViewport()!.zoom
      await click('Team 1')
      const first = picture()
      expect(Object.keys(first)).toHaveLength(15)
      expect(first).not.toMatchObject(
        Object.fromEntries(
          Object.entries(overview).filter(([key]) => key in first)
        )
      )
      await click('Team 2')
      await click('Team 2')
      expect(picture()).toEqual(first)
      await click('Team 2')
      // In another order, the last one brings everything back.
      await click('Team 1')
      await click('Team 2')
      expect(picture()).toEqual(overview)
      expect(ref.current!.getViewport()!.zoom).toBeCloseTo(zoom)
      // The group opens as it did before.
      await click('Team 1')
      expect(picture()).toEqual(first)
    })

    it('leaves the picture alone after a person moved a node', async () => {
      await render(props)
      await click('Team 1')
      const engine = ref.current!.getEngine()!
      const [key] = Object.keys(picture()).filter((id) => id.startsWith('1-'))
      act(() => {
        engine.updateNodePosition(key!, { x: 900, y: 900 })
      })
      const before = picture()
      await click('Team 1')
      const after = picture()
      for (const id of Object.keys(after).filter((id) => id in before))
        expect(after[id]).toEqual(before[id])
    })
  })

  it('only proposes a change when the app controls the closed groups', async () => {
    const onCollapsedGroupsChange = vi.fn()
    const props = { groups: shop, onCollapsedGroupsChange }
    await render({ ...props, collapsedGroupIds: [] })
    await click('Shop')
    expect(onCollapsedGroupsChange.mock.calls).toEqual([[['shop']]])
    expect(visible()).toHaveLength(3)
    await render({ ...props, collapsedGroupIds: ['shop', 'gone'] })
    expect(visible()).toEqual(['Web', 'Shop'])
  })

  it('does not refresh the view for equal inline groups', async () => {
    const inline = () => [
      { id: 'shop', label: 'Shop', nodeIds: ['orders', 'stock'] }
    ]
    await render({ groups: inline(), collapsedGroupIds: [] })
    const refresh = vi.spyOn(ref.current!.getEngine()!, 'setViewGroups')
    await render({ groups: inline(), collapsedGroupIds: [] })
    expect(refresh).not.toHaveBeenCalled()
    await render({ groups: [{ ...inline()[0]!, nodeIds: ['stock'] }] })
    expect(refresh).toHaveBeenCalledOnce()
    await render({})
    expect(button('Shop')).toBeNull()
  })

  it('keeps the button of an open group above the numbers on closed ones', async () => {
    await render({ groups: shop, collapsedGroupIds: [] })
    expect(button('Shop')!.style.zIndex).toBe('1')
    await render({ groups: shop, collapsedGroupIds: ['shop'] })
    expect(button('Shop')!.style.zIndex).toBe('')
  })

  it('leaves the buttons out on request', async () => {
    await render({ groups: shop, collapseControls: false })
    expect(button('Shop')).toBeNull()
  })

  it('works with the smaller component', async () => {
    await render({ groups: shop }, SlimGraph)
    await click('Shop')
    expect(visible()).toEqual(['Web', 'Shop'])
  })
})

describe('collapsible trees', () => {
  it('hides a branch, arranges the rest and keeps the pressed node in place', async () => {
    const onCollapsedNodesChange = vi.fn()
    const layout = createTreeLayout()
    await render({
      graph: tree,
      layout,
      collapsible: true,
      defaultCollapsedNodeIds: ['left'],
      onCollapsedNodesChange
    })
    expect(visible()).toEqual(['root', 'left', 'right'])
    expect(button('left')!.textContent).toBe('+1')
    expect(button('left')!.getAttribute('aria-label')).toBe('left +1')
    expect(button('right')).toBeNull()
    const onScreen = () => {
      const engine = ref.current!.getEngine()!
      const { center, zoom } = engine.getViewport()
      const { position } = engine
        .viewSnapshot()
        .nodes.find(({ id }) => id === 'left')!
      return [(position!.x - center.x) * zoom, (position!.y - center.y) * zoom]
    }
    const before = onScreen()
    await click('left')
    expect(onCollapsedNodesChange).toHaveBeenLastCalledWith([])
    expect(visible()).toEqual(['root', 'left', 'right', 'leaf'])
    const after = onScreen()
    expect(after[0]).toBeCloseTo(before[0]!)
    expect(after[1]).toBeCloseTo(before[1]!)
    expect(
      ref
        .current!.getEngine()!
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
          predicate: ({ id }) => id !== 'right'
        }
      ]
    })
    expect(visible()).toEqual(['root', 'left'])
  })

  it('leaves the camera alone when the app moves it after the layout', async () => {
    // Three children make the branch wider, so the layout moves its parent.
    const more = ['leaf2', 'leaf3']
    await render({
      graph: {
        nodes: [...tree.nodes, ...more.map((id) => ({ id, label: id }))],
        edges: [
          ...tree.edges,
          ...more.map((id) => ({ id, source: 'left', target: id }))
        ]
      },
      layout: createHierarchicalLayout(),
      collapsible: true,
      defaultCollapsedNodeIds: ['left']
    })
    const engine = ref.current!.getEngine()!
    const camera = { center: { x: 12, y: 34 }, zoom: 1.5 }
    const position = () =>
      engine.viewSnapshot().nodes.find(({ id }) => id === 'left')!.position
    const before = position()
    const stop = engine.onLifecycle('layout:completed', () => {
      engine.setViewport(camera)
    })
    await click('left')
    stop()
    // The layout moved the pressed node, so the graph would shift the camera.
    expect(position()).not.toEqual(before)
    expect(engine.getViewport()).toMatchObject(camera)
  })
})

describe('changed props', () => {
  it('keeps the engine, the closed groups and the controls with a new theme', async () => {
    const children = [
      React.createElement(GraphControls, { key: 'controls' }),
      React.createElement(GraphMinimap, { key: 'minimap' })
    ]
    const themed = (fill: string) => ({
      children,
      groups: shop,
      theme: { label: { fill } }
    })
    await render(themed('#111111'))
    await click('Shop')
    const engine = ref.current!.getEngine()
    const zoomIn = button('Zoom in')!
    await render(themed('#eeeeee'))
    expect(ref.current!.getEngine()).toBe(engine)
    expect(visible()).toEqual(['Web', 'Shop'])
    expect(button('Zoom in')).toBe(zoomIn)
    expect(zoomIn.parentElement!.style.color).toBe('#eeeeee')
    expect(container.querySelectorAll('[aria-label="Shop +2"]')).toHaveLength(1)
  })
})

describe('labels of the default renderer', () => {
  /** Labels drawn since the last call. */
  function drawnLabels() {
    const drawn = new Set<string>()
    const context: unknown = new Proxy(
      {},
      {
        get: (_, key) =>
          key === 'measureText'
            ? (text: string) => ({ width: text.length * 6 })
            : key === 'fillText'
              ? (text: string) => drawn.add(text)
              : () => undefined,
        set: () => true
      }
    )
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(
      () => context as never
    )
    return () => {
      drawn.clear()
      ref.current!.getEngine()!.render()
      return [...drawn].sort()
    }
  }
  const close = {
    nodes: ['Web', 'Orders', 'Stock'].map((label, index) => ({
      id: label,
      label,
      position: { x: index * 5, y: 0 }
    })),
    edges: []
  }
  const every = ['Orders', 'Stock', 'Web']

  it('draws every label when asked, also after mounting', async () => {
    const labels = drawnLabels()
    await render({ graph: close })
    const engine = ref.current!.getEngine()
    const few = labels()
    expect(few.length).toBeLessThan(3)
    await render({ graph: close, labels: { mode: 'all' } })
    expect(labels()).toEqual(every)
    await render({ graph: close })
    expect(labels()).toEqual(few)
    expect(ref.current!.getEngine()).toBe(engine)
  })

  it('uses the first options and ignores equal new objects', async () => {
    const labels = drawnLabels()
    await render({ graph: close, labels: { mode: 'all' } })
    expect(labels()).toEqual(every)
    const draw = vi.spyOn(ref.current!.getEngine()!, 'render')
    const setLabels = vi.spyOn(
      OnDemandCanvasGraphRenderer.prototype as SlimCanvasGraphRenderer,
      'setLabels'
    )
    await render({ graph: close, labels: { mode: 'all' } })
    expect(setLabels).not.toHaveBeenCalled()
    await render({ graph: close, labels: { mode: 'all', padding: 9 } })
    expect(setLabels).toHaveBeenCalledOnce()
    draw.mockRestore()
  })

  it('reports options that make no sense and stays usable', async () => {
    const onError = vi.fn()
    await render({ graph: close, onError })
    await render({ graph: close, onError, labels: { nodeGap: -1 } })
    expect(onError).toHaveBeenCalled()
    expect(visible()).toEqual(['Web', 'Orders', 'Stock'])
  })
})

describe('preserved positions with open groups', () => {
  it('keeps a new node out of the box of a group it is not in', async () => {
    const more = {
      nodes: [...services.nodes, { id: 'mail', label: 'Mail' }],
      edges: [
        ...services.edges,
        { id: 'c', source: 'stock', target: 'mail', directed: false }
      ]
    }
    const place = () =>
      ref
        .current!.getEngine()!
        .viewSnapshot()
        .nodes.find(({ id }) => id === 'mail')!.position!
    const props = {
      groups: shop,
      layout: null,
      graphUpdatePolicy: 'preserve'
    } as const
    await render(props)
    await render({ ...props, graph: more })
    const { x, y } = place()
    // The box reaches 28 pixels past the circles, and 12 more for its name.
    const inside = x > 40 && x < 260 && y > -72 && y < 60
    expect(inside).toBe(false)
  })
})

describe('animated layouts', () => {
  const frame = () =>
    act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve))
    })
  const show = (props: Partial<GraphProps>) =>
    act(async () =>
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(Graph, { graph: tree, ref, ...props })
        )
      )
    )
  const animation = () => ref.current!.getEngine()!.getDiagnostics().runtime
  const drawn = (id: string) => {
    const engine = ref.current!.getEngine()!
    return engine.pickFocused({ type: 'node', id }, true)?.screenPoint
  }

  it('moves to a new layout prop and reports the final camera once', async () => {
    const onViewportChange = vi.fn()
    const props = {
      graph: tree,
      onViewportChange,
      layoutOptions: { animate: { durationMs: 200 }, fitToView: true }
    }
    await render({ ...props, layout: createTreeLayout({ direction: 'TB' }) })
    expect(animation().animation).toBe(false)
    onViewportChange.mockClear()

    await show({
      ...props,
      layout: createHierarchicalLayout({ direction: 'LR' })
    })
    // The first animated layout loads some code while the layout runs.
    await act(() => vi.dynamicImportSettled())
    await frame()
    expect(animation().animation).toBe(true)
    expect(onViewportChange).toHaveBeenCalledOnce()
    await act(() => new Promise((resolve) => setTimeout(resolve, 260)))
    expect(animation()).toMatchObject({ animation: false, motionOwners: 0 })
    expect(onViewportChange).toHaveBeenCalledOnce()
    const { center, zoom } = ref.current!.getViewport()!
    expect(onViewportChange.mock.calls[0]![0]).toMatchObject({ center, zoom })
  })

  it('keeps the opened node under the pointer while its branch grows', async () => {
    // Three children make the branch wider, so the layout moves its parent.
    const more = ['leaf2', 'leaf3']
    const props = {
      graph: {
        nodes: [...tree.nodes, ...more.map((id) => ({ id, label: id }))],
        edges: [
          ...tree.edges,
          ...more.map((id) => ({ id, source: 'left', target: id }))
        ]
      },
      layout: createTreeLayout({ direction: 'TB' }),
      layoutOptions: { animate: { durationMs: 150 } },
      collapsible: true
    }
    await render({ ...props, collapsedNodeIds: ['left'] })
    const before = drawn('left')!
    await show({ ...props, collapsedNodeIds: [] })
    let moving = 0
    for (let index = 0; index < 40; index++) {
      if (animation().animation) moving++
      const { x, y } = drawn('left')!
      expect(x).toBeCloseTo(before.x, 3)
      expect(y).toBeCloseTo(before.y, 3)
      await frame()
    }
    expect(moving).toBeGreaterThan(2)
    expect(visible()).toContain('leaf')
  })
})
