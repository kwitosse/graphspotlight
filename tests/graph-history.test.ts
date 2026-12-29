// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  attachGraphFilter,
  attachGraphHistory,
  attachGraphNeighborhood,
  attachGraphPathFinder,
  createGraphEngine,
  type GraphEngine,
  type GraphHistoryChange,
  type GraphHistoryHandle,
  type GraphHistoryOptions,
  type GraphHistoryPart,
  type GraphHistoryState,
  type GraphHistoryStep,
  type GraphHistoryTexts
} from '@graphspotlight/engine'
import {
  Graph,
  GraphHistory,
  GraphNeighborhood,
  type GraphHistoryRef,
  type GraphNeighborhoodFocus,
  type GraphRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Service {
  readonly team: string
}
const services: RawGraph<Service> = {
  nodes: ['web', 'api', 'orders', 'stock'].map((id, index) => ({
    id,
    label: id[0]!.toUpperCase() + id.slice(1),
    position: { x: index * 300, y: (index % 2) * 200 },
    data: { team: index % 2 ? 'Shop' : 'Platform' }
  })),
  edges: [
    ['web', 'api'],
    ['api', 'orders'],
    ['orders', 'stock']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}
/** Longer than a camera needs to come to rest. */
const REST = 480
const settle = (milliseconds = 60): Promise<unknown> =>
  vi.isFakeTimers()
    ? vi.advanceTimersByTimeAsync(milliseconds)
    : new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector)
]
const button = (name: string) =>
  all('button').find(
    (button) =>
      (button.getAttribute('aria-label') ?? button.textContent) === name
  )!
const nodesOf = (engine: GraphEngine<Service>) =>
  engine
    .viewSnapshot()
    .nodes.map(({ id }) => id)
    .join(' ')

let host: HTMLElement
beforeEach(() => {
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
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 800, 600)
  )
  // Camera moves end at once.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion')
  }))
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

describe('attachGraphHistory', () => {
  let engine: GraphEngine<Service>
  let history: GraphHistoryHandle
  const names = () => history.getState().steps.map(({ name }) => name)
  const attach = async (options: GraphHistoryOptions = {}) => {
    const element = document.createElement('div')
    host.append(element)
    history = attachGraphHistory(element, engine, options)
    engine.render()
    await settle(REST)
  }
  const select = (...ids: string[]) => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ids
    })
    engine.render()
  }
  const selected = () => engine.getInteractionState().selectedNodeIds
  const pan = (x: number, zoom = 1) => {
    engine.setViewport({ center: { x, y: 0 }, zoom })
    engine.render()
  }
  beforeEach(() => {
    vi.useFakeTimers()
    engine = createGraphEngine({
      graph: services,
      renderer: new CanvasGraphRenderer(),
      viewport: createViewport({ width: 800, height: 600 })
    })
    engine.mount(host)
    engine.render()
  })
  afterEach(() => {
    engine.destroy()
    vi.useRealTimers()
  })

  it('goes back and forward through selections and hidden nodes', async () => {
    await attach()
    select('api')
    await settle()
    engine.setHiddenItems({ nodeIds: ['stock'], edgeIds: [] })
    engine.render()
    await settle()
    expect(names()).toEqual(['Start', 'Selected Api', 'Hid Stock'])
    expect(history.back()).toBe(true)
    expect(nodesOf(engine)).toBe('web api orders stock')
    expect(selected()).toEqual(['api'])
    button('Back').click()
    expect(selected()).toEqual([])
    expect(history.back()).toBe(false)
    expect(button('Back').getAttribute('aria-disabled')).toBe('true')
    await settle(REST)
    // What a step brings back is no new step.
    expect(names()).toHaveLength(3)
    history.goTo(2)
    expect(nodesOf(engine)).toBe('web api orders')
    expect(selected()).toEqual(['api'])
    history.goTo(0)
    select('web')
    await settle(REST + 100)
    select('orders')
    await settle()
    expect(names().at(-1)).toBe('Selected Orders')
  })

  it('drops the later steps after something new', async () => {
    await attach()
    select('api')
    await settle(REST)
    history.back()
    await settle(REST)
    select('web')
    await settle()
    expect(names()).toEqual(['Start', 'Selected Web'])
    expect(history.forward()).toBe(false)
  })

  it('keeps what happens beside the graph right after going back', async () => {
    const beside = document.body.appendChild(document.createElement('button'))
    beside.addEventListener('click', () => select('orders'))
    await attach()
    select('api')
    await settle(REST)
    pan(700)
    await settle(REST)
    history.back()
    await settle(20)
    beside.click()
    await settle(REST)
    expect(names()).toEqual(['Start', 'Selected Api', 'Selected Orders'])
    history.back()
    expect(selected()).toEqual(['api'])
    history.forward()
    beside.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await settle(REST)
    // A press alone is no step.
    expect(names()).toHaveLength(3)
  })

  it('stops when the graph goes away while the camera returns', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    await attach()
    select('api')
    await settle(REST)
    history.back()
    // Something else moves the camera, so the history brings it back again.
    pan(700)
    await settle(REST)
    engine.destroy()
    // It throws now, and nobody could catch that.
    const read = vi.spyOn(engine, 'getInteractionState')
    await settle(REST)
    expect(read).not.toHaveBeenCalled()
  })

  it('joins small camera moves and keeps large ones', async () => {
    await attach()
    select('api')
    await settle(REST)
    pan(40)
    await settle(REST)
    pan(80)
    await settle(REST)
    expect(names()).toEqual(['Start', 'Selected Api'])
    for (const x of [400, 700, 900]) {
      pan(x)
      await settle(20)
    }
    await settle(REST)
    expect(names()).toEqual(['Start', 'Selected Api', 'Moved the view'])
    history.back()
    // Back to where the camera last rested in this step.
    expect(engine.getViewport().center.x).toBe(80)
    history.forward()
    expect(engine.getViewport().center.x).toBe(900)
  })

  it('starts a new step when its layout begins before the next frame', async () => {
    await attach()
    select('api')
    await settle(REST)
    const started = vi.fn()
    engine.onLifecycle('layout:started', started)
    engine.setLayout({
      run: () => ({ positions: [] })
    })
    const run = engine.runLayout()
    expect(started).toHaveBeenCalledOnce()
    select('orders')
    await settle(REST)
    await run
    expect(names()).toEqual(['Start', 'Selected Api', 'Selected Orders'])
    history.back()
    expect(selected()).toEqual(['api'])
  })

  it('adds no step when it loads steps while the camera still moves', async () => {
    await attach()
    select('api')
    pan(100)
    await settle(20)
    history.setState(history.getState())
    pan(900)
    await settle(REST)
    expect(names()).toEqual(['Start', 'Selected Api'])
    pan(0)
    await settle(REST)
    expect(names()).toEqual(['Start', 'Selected Api', 'Moved the view'])
  })

  it('takes filters and paths back', async () => {
    // The panel of the path finder loads.
    vi.useRealTimers()
    const [filterElement, pathElement] = [0, 1].map(() =>
      host.appendChild(document.createElement('div'))
    )
    const filter = attachGraphFilter(filterElement!, engine, {
      facets: [
        { id: 'team', label: 'Team', nodeValue: ({ data }) => data?.team }
      ]
    })
    const finder = attachGraphPathFinder(pathElement!, engine, {})
    await attach({ parts: ['filter', 'path'] })
    filter.setHidden({ team: ['Shop'] })
    engine.render()
    await settle()
    expect(nodesOf(engine)).toBe('web orders')
    filter.setHidden({})
    engine.render()
    await settle(REST)
    finder.open({ sourceId: 'web', targetId: 'stock' })
    engine.render()
    await settle()
    // The selection is not a part of this history.
    select('api')
    await settle()
    // The filter was taken back at once, so nothing is left of it.
    expect(names()).toEqual(['Start', 'Path from Web to Stock'])
    history.back()
    expect(button('Find path').getAttribute('aria-expanded')).toBe('false')
    history.forward()
    await settle()
    expect(all('ol button').map(({ textContent }) => textContent)).toEqual([
      'Web',
      'Api',
      'Orders',
      'Stock'
    ])
    expect(selected()).toEqual(['api'])
  })

  it('keeps a selection when the path of the same click goes away', async () => {
    vi.useRealTimers()
    const element = host.appendChild(document.createElement('div'))
    const finder = attachGraphPathFinder(element, engine, {})
    await attach()
    select('api')
    await settle(REST)
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['stock']
    })
    finder.open({ sourceId: 'web', targetId: 'stock' })
    engine.render()
    await settle()
    finder.close()
    engine.render()
    await settle(REST)
    expect(names()).toEqual(['Start', 'Selected Api', 'Selected Stock'])
    history.back()
    expect(selected()).toEqual(['api'])
  })

  it('knows a control that appeared after the last frame', async () => {
    await attach({ parts: ['focus'] })
    // The graph rests, so nothing is drawn when the control appears.
    const focus = attachGraphNeighborhood(engine, { nodeId: null })
    focus.update({ nodeId: 'web' })
    engine.render()
    await settle()
    expect(names()).toEqual(['Start', 'Focused on Web'])
    history.back()
    expect(nodesOf(engine)).toBe('web api orders stock')
  })

  it('leaves the edits of an editor alone', async () => {
    await attach()
    const edits = createEditHistory(engine.store)
    select('api')
    await settle()
    edits.apply('Remove', [{ type: 'remove-node', id: 'stock' }])
    engine.render()
    await settle()
    expect(names()).toEqual(['Start', 'Selected Api'])
    history.back()
    expect(nodesOf(engine)).toBe('web api orders')
    expect(selected()).toEqual([])
    expect(edits.undo().ok).toBe(true)
    engine.render()
    expect(nodesOf(engine)).toBe('web api orders stock')
    expect(history.forward()).toBe(true)
  })

  it('stores its steps as JSON and names them in another language', async () => {
    const labels: GraphHistoryTexts = {
      group: 'Verlauf',
      back: 'Zurück',
      step: ({ part, names }: GraphHistoryChange) =>
        part === 'start' ? 'Anfang' : `Ausgewählt: ${names.join()}`
    }
    const states: GraphHistoryState[] = []
    await attach({ labels, onHistoryChange: (state) => states.push(state) })
    select('api')
    await settle(REST)
    const stored = JSON.parse(
      JSON.stringify(states.at(-1))
    ) as GraphHistoryState
    const steps: readonly GraphHistoryStep[] = stored.steps
    expect(steps.map(({ name }) => name)).toEqual(['Anfang', 'Ausgewählt: Api'])
    expect(button('Zurück')).toBeDefined()
    history()
    expect(all('button')).toHaveLength(0)
    await attach({ defaultState: stored })
    expect(names()).toEqual(['Anfang', 'Ausgewählt: Api'])
    history.back()
    expect(selected()).toEqual([])
    history.clear()
    await settle(REST)
    expect(names()).toEqual(['Start'])
    history.setState(stored)
    expect(history.getState()).toEqual(stored)
    expect(history.goTo(stored.current)).toBe(true)
    expect(selected()).toEqual(['api'])
    expect(history.goTo(7)).toBe(false)
  })

  it('keeps no more steps than allowed and lists them', async () => {
    await attach({ maxSteps: 3 })
    for (const id of ['web', 'api', 'orders', 'stock']) {
      select(id)
      await settle(REST)
    }
    button('Steps').click()
    const rows = () => all('ol button').map(({ textContent }) => textContent)
    expect(rows()).toEqual([
      'Selected Stock',
      'Selected Orders',
      'Selected Api'
    ])
    all('ol button')[2]!.click()
    expect(selected()).toEqual(['api'])
    expect(document.querySelector('[aria-current]')?.textContent).toBe(
      'Selected Api'
    )
    const parts: readonly GraphHistoryPart[] = ['camera']
    expect(() =>
      attachGraphHistory(document.createElement('div'), engine, {
        parts,
        maxSteps: 0
      })
    ).toThrow('maxSteps')
  })
})

describe('GraphHistory', () => {
  let root: Root
  const view: { current: GraphRef | null } = { current: null }
  const history = React.createRef<GraphHistoryRef>()
  const run = (action: () => void) =>
    act(async () => {
      action()
      await settle(500)
    })
  const render = async (
    props: Record<string, unknown>,
    ...children: React.ReactNode[]
  ) => {
    await run(() =>
      root.render(
        React.createElement(
          Graph,
          { ref: view, graph: services, ...props } as never,
          React.createElement(GraphHistory, { ref: history, key: 'history' }),
          ...children
        )
      )
    )
    await run(() => {})
  }
  const names = () => history.current!.getState()!.steps.map(({ name }) => name)
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    root = createRoot(host)
  })
  afterEach(() => act(() => root.unmount()))

  it('opens and closes groups, also those that the app keeps', async () => {
    const groups = [{ id: 'shop', label: 'Shop', nodeIds: ['orders', 'stock'] }]
    const onChange = vi.fn<(ids: readonly string[]) => void>()
    const props = { groups, onCollapsedGroupsChange: onChange }
    await render({ ...props, collapsedGroupIds: ['shop'] })
    await render({ ...props, collapsedGroupIds: [] })
    expect(names()).toEqual(['Start', 'Opened Shop'])
    await run(() => void history.current!.back())
    expect(onChange).toHaveBeenLastCalledWith(['shop'])
    await render({ ...props, collapsedGroupIds: ['shop'] })
    expect(names()).toEqual(['Start', 'Opened Shop'])
    expect(history.current!.getState()!.current).toBe(0)
  })

  it('reports another neighborhood to the app', async () => {
    const onFocusChange = vi.fn<(focus: GraphNeighborhoodFocus) => void>()
    const focus = (nodeId: string | null) =>
      React.createElement(GraphNeighborhood, {
        key: 'focus',
        nodeId,
        onFocusChange
      })
    await render({}, focus(null))
    await render({}, focus('web'))
    expect(names()).toEqual(['Start', 'Focused on Web'])
    await run(() => void history.current!.back())
    expect(onFocusChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ nodeId: null })
    )
    expect(view.current!.getEngine()!.viewSnapshot().nodes).toHaveLength(4)
  })

  it('proposes a selection that the app controls', async () => {
    const onSelectionChange = vi.fn()
    await render({ selection: { selectedNodeIds: [] }, onSelectionChange })
    await render({
      selection: { selectedNodeIds: ['api'] },
      onSelectionChange
    })
    expect(names()).toEqual(['Start', 'Selected Api'])
    await run(() => void history.current!.back())
    expect(onSelectionChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ selectedNodeIds: [] })
    )
  })
})
