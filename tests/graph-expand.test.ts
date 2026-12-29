// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import {
  attachGraphChanges,
  attachGraphExpand,
  attachGraphGroupPicker,
  attachGraphHistory,
  createGraphEngine,
  createGraphPositionMemory,
  getExpandMenuItems,
  type GraphEngine,
  type GraphExpandHandle,
  type GraphExpandOptions,
  type GraphNeighborRequest,
  type GraphNeighbors
} from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const settle = (milliseconds = 30) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds))
const all = (selector: string) => [
  ...document.querySelectorAll<HTMLElement>(selector)
]
const names = () =>
  all('button').map((button) => button.getAttribute('aria-label'))
const button = (name: string) =>
  all('button').find((button) => button.getAttribute('aria-label') === name)!
const said = () => all('[role="status"]')[0]!.textContent

const start: RawGraph = {
  nodes: [
    { id: 'ada', label: 'Ada', position: { x: 0, y: 0 } },
    { id: 'ben', label: 'Ben', position: { x: 300, y: 0 } }
  ],
  edges: [{ id: 'ada-ben', source: 'ada', target: 'ben' }]
}
/** The neighbors `from` to `to` of a node, called `ada1` and so on. */
const people = (of: GraphId, from: number, to: number): GraphNeighbors => {
  const nodes = Array.from({ length: to - from + 1 }, (_, index) => ({
    id: `${of}${from + index}`,
    label: `${of} ${from + index}`
  }))
  return {
    nodes,
    edges: nodes.map(({ id }) => ({
      id: `${of}-${id}`,
      source: of,
      target: id
    }))
  }
}

let host: HTMLElement
const engines: GraphEngine[] = []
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
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  for (const engine of engines.splice(0)) engine.destroy()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function show(
  options: Partial<GraphExpandOptions> & Pick<GraphExpandOptions, 'load'>,
  graph = start
) {
  const engine = createGraphEngine({
    graph,
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({ width: 800, height: 600 })
  })
  engines.push(engine)
  engine.mount(host)
  const expand = attachGraphExpand(engine, { buttons: 'all', ...options })
  engine.render()
  return { engine, expand }
}
const ids = (engine: GraphEngine) => engine.snapshot().nodes.map(({ id }) => id)
const edgeIds = (engine: GraphEngine) =>
  engine.snapshot().edges.map(({ id }) => id)
const placeOf = (engine: GraphEngine, id: GraphId) =>
  engine.store.getNode(id)!.position!

describe('opening neighbors', () => {
  it('adds them near their node and takes them away again', async () => {
    const onOpenedChange = vi.fn()
    const { engine, expand } = show({
      load: () => people('ada', 1, 3),
      onOpenedChange
    })
    button('Show neighbors: Ada').click()
    await settle()
    expect(ids(engine)).toEqual(['ada', 'ben', 'ada1', 'ada2', 'ada3'])
    expect(placeOf(engine, 'ben')).toEqual({ x: 300, y: 0 })
    for (const id of ['ada1', 'ada2', 'ada3']) {
      const { x, y } = placeOf(engine, id)
      expect(Math.hypot(x, y)).toBeLessThan(150)
    }
    expect(said()).toBe('3 neighbors of Ada added')
    expect(onOpenedChange).toHaveBeenLastCalledWith(['ada'])
    engine.render()
    // Nothing is left to load.
    expect(names()).not.toContain('Show more neighbors: Ada')

    button('Hide neighbors: Ada').click()
    expect(ids(engine)).toEqual(['ada', 'ben'])
    expect(edgeIds(engine)).toEqual(['ada-ben'])
    expect(said()).toBe('3 neighbors of Ada hidden')
    expect(expand.getOpened()).toEqual([])
    expect(onOpenedChange).toHaveBeenLastCalledWith([])
  })

  it('keeps the keyboard at the node when its button goes away', async () => {
    const { engine, expand } = show({
      load: () => people('ada', 1, 3),
      buttons: 'active'
    })
    const select = (...selectedNodeIds: GraphId[]) => {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds
      })
      engine.render()
    }
    const focused = () => document.activeElement?.getAttribute('aria-label')
    select('ada')
    button('Show neighbors: Ada').focus()
    button('Show neighbors: Ada').click()
    await settle()
    engine.render()
    expect(focused()).toBe('Hide neighbors: Ada')
    button('Hide neighbors: Ada').click()
    engine.render()
    expect(focused()).toBe('Show neighbors: Ada +3')
    // Without any button, the graph itself has the keyboard.
    select()
    expect(names()).toEqual([])
    expect(document.activeElement).not.toBe(document.body)
    expect(host.contains(document.activeElement)).toBe(true)
    // Nobody loses a focus that is somewhere else.
    const field = document.createElement('input')
    document.body.append(field)
    select('ada')
    field.focus()
    expand.open('ada')
    await settle()
    select()
    expect(document.activeElement).toBe(field)
  })

  it('does not take opened neighbors for new data', async () => {
    const onChangesChange = vi.fn()
    const { engine, expand } = show({ load: () => people('ada', 1, 3) })
    const element = document.createElement('div')
    host.append(element)
    attachGraphChanges(element, engine, {
      before: { nodes: [start.nodes[0]!] },
      onChangesChange
    })
    expand.open('ada')
    await settle()
    engine.render()
    expect(ids(engine)).toHaveLength(5)
    // The code of the comparison loads first.
    await vi.waitFor(() => expect(onChangesChange).toHaveBeenCalled())
    engine.render()
    expect(onChangesChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        addedNodeIds: ['ben'],
        addedEdgeIds: ['ada-ben']
      })
    )
  })

  it('puts new nodes into the groups that a person chose', async () => {
    const team = (data: string) => ({ data: { team: data } })
    const { engine, expand } = show(
      {
        load: () => ({
          nodes: people('ada', 1, 3).nodes.map((node) => ({
            ...node,
            ...team('A')
          }))
        })
      },
      {
        nodes: [
          { ...start.nodes[0]!, ...team('A') },
          { ...start.nodes[1]!, ...team('B') }
        ]
      }
    )
    const element = document.createElement('div')
    host.append(element)
    attachGraphGroupPicker(element, engine, {
      fields: [
        {
          label: 'team',
          nodeValue: ({ data }) => (data as { team: string }).team
        }
      ],
      defaultGrouping: { groupBy: ['team'] }
    })
    engine.render()
    expand.open('ada')
    // The groups can start a layout, and the neighbors wait for its end.
    await vi.waitFor(
      () => {
        engine.render()
        expect(ids(engine)).toHaveLength(5)
      },
      { timeout: 4000 }
    )
    const { grouping } = engine.getViewConfiguration()
    expect(
      grouping!.groups.map(({ nodeIds }) => nodeIds!.length).sort()
    ).toEqual([1, 4])
  })

  it('starts from a single node without a position', async () => {
    const { engine } = show(
      { load: () => people('ada', 1, 3) },
      { nodes: [{ id: 'ada', label: 'Ada' }], edges: [] }
    )
    button('Show neighbors: Ada').click()
    await settle()
    expect(placeOf(engine, 'ada')).toEqual({ x: 0, y: 0 })
    const places = ['ada', 'ada1', 'ada2', 'ada3'].map((id) =>
      placeOf(engine, id)
    )
    for (const [index, { x, y }] of places.entries())
      for (const other of places.slice(index + 1))
        expect(Math.hypot(x - other.x, y - other.y)).toBeGreaterThan(40)
  })

  it('loads once and opens again at the same places', async () => {
    const load = vi.fn(() => people('ada', 1, 3))
    const { engine, expand } = show({ load })
    expand.open('ada')
    await settle()
    const before = placeOf(engine, 'ada2')
    expand.close('ada')
    expand.open('ada')
    expect(load).toHaveBeenCalledTimes(1)
    expect(placeOf(engine, 'ada2')).toEqual(before)
  })

  it('keeps what another opened node needs', async () => {
    const { engine, expand } = show({
      load: ({ node: { id } }) => ({
        nodes: [{ id: 'shared' }, { id: `only-${id}` }],
        edges: ['shared', `only-${id}`].map((target) => ({
          id: `${id}-${target}`,
          source: id,
          target
        }))
      })
    })
    expand.open('ada')
    expand.open('ben')
    await settle()
    expect(ids(engine)).toHaveLength(5)
    expand.close('ada')
    expect(ids(engine)).toEqual(['ada', 'ben', 'shared', 'only-ben'])
    expect(edgeIds(engine)).toEqual(['ada-ben', 'ben-shared', 'ben-only-ben'])
    expand.close('ben')
    expect(ids(engine)).toEqual(['ada', 'ben'])
  })

  it('closes what only hangs on a closed node', async () => {
    const { engine, expand } = show({
      load: ({ node: { id } }) => people(id, 1, 2)
    })
    expand.open('ada')
    await settle()
    expand.open('ada1')
    await settle()
    expect(ids(engine)).toContain('ada12')
    expand.close('ada')
    expect(ids(engine)).toEqual(['ada', 'ben'])
    expect(expand.getOpened()).toEqual([])
  })

  it('shows many neighbors in parts and says how many are left', async () => {
    const load = vi.fn(() => people('ada', 1, 60))
    const { engine, expand } = show({ load, neighborCount: () => 61 })
    // Ben is one of the 61 and there already.
    expect(names()).toContain('Show neighbors: Ada +60')
    expand.open('ada')
    await settle()
    engine.render()
    expect(ids(engine)).toHaveLength(27)
    expect(said()).toBe('25 neighbors of Ada added, 35 more')
    button('Show more neighbors: Ada +35').click()
    button('Hide neighbors: Ada')
    expect(ids(engine)).toHaveLength(52)
    expand.open('ada')
    expect(ids(engine)).toHaveLength(62)
    expect(load).toHaveBeenCalledTimes(1)
    engine.render()
    expect(names().filter((name) => name?.includes('Ada'))).toEqual([
      'Hide neighbors: Ada'
    ])
  })

  it('asks the server for the next part', async () => {
    const load = vi.fn(({ next }: GraphNeighborRequest) =>
      Promise.resolve(
        next === undefined
          ? { ...people('ada', 1, 2), next: 'b', remaining: 7 }
          : people('ada', 3, 4)
      )
    )
    const { engine, expand } = show({ load })
    expand.open('ada')
    await settle()
    engine.render()
    expect(names()).toContain('Show more neighbors: Ada +7')
    expand.open('ada')
    await settle()
    expect(load.mock.calls.map(([{ next }]) => next)).toEqual([undefined, 'b'])
    expect(ids(engine)).toHaveLength(6)
  })

  it('goes on when a part has nothing new', async () => {
    const load = vi.fn(({ next }: GraphNeighborRequest) =>
      next === undefined
        ? { nodes: [{ id: 'ben' }], next: 1 }
        : people('ada', 1, 1)
    )
    const { engine, expand } = show({ load })
    expand.open('ada')
    await settle()
    expect(ids(engine)).toEqual(['ada', 'ben', 'ada1'])
  })

  it('says when there is nothing more', async () => {
    const { engine, expand } = show({
      load: () => ({ nodes: [{ id: 'ben' }] })
    })
    expand.open('ada')
    await settle()
    engine.render()
    expect(said()).toBe('No more neighbors of Ada')
    expect(names().filter((name) => name?.includes('Ada'))).toEqual([])
  })

  it('shows a failure and tries again', async () => {
    const onError = vi.fn()
    const load = vi
      .fn<GraphExpandOptions['load']>()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockImplementation(() => people('ada', 1, 1))
    const { engine } = show({ load, onError })
    button('Show neighbors: Ada').click()
    engine.render()
    expect(names()).toContain('Stop loading: Ada')
    await settle()
    engine.render()
    expect(onError).toHaveBeenCalledWith(new Error('Offline'))
    const retry = button('Loading failed. Try again: Ada')
    expect(retry.title).toBe('Offline')
    retry.click()
    await settle()
    expect(ids(engine)).toContain('ada1')
  })

  it('names what is wrong with an answer and changes nothing', async () => {
    const onError = vi.fn()
    const answers: unknown[] = [
      undefined,
      { nodes: [{}] },
      { nodes: [{ id: 'x' }], edges: [{ source: 'ada', target: 'x' }] },
      { nodes: [], edges: [{ id: 'e', source: 'ada', target: 'x' }] }
    ]
    const { engine, expand } = show({
      load: () => answers.shift() as GraphNeighbors,
      onError
    })
    for (let index = 0; index < 4; index++) {
      expand.open('ada')
      await settle(5)
    }
    const messages = onError.mock.calls.map(([error]) => String(error))
    expect(messages[0]).toContain('list of `nodes`')
    expect(messages[2]).toContain('without an `id`')
    expect(messages[3]).toContain('but not its node "x"')
    expect(messages).toHaveLength(4)
    expect(ids(engine)).toEqual(['ada', 'ben'])
  })

  it('never lets a late answer change the graph', async () => {
    const signals: AbortSignal[] = []
    const { engine, expand } = show({
      load: async ({ signal }) => {
        signals.push(signal)
        await settle(20)
        return people('ada', 1, 1)
      }
    })
    expand.open('ada')
    expand.close('ada')
    expand.open('ada')
    engine.loadGraph({ nodes: [{ id: 'other' }], edges: [] })
    await settle(60)
    expect(signals.map(({ aborted }) => aborted)).toEqual([true, true])
    expect(ids(engine)).toEqual(['other'])
  })
})

describe('new data from the app', () => {
  it('keeps opened neighbors where they are', async () => {
    const { engine, expand } = show({ load: () => people('ada', 1, 2) })
    expand.open('ada')
    await settle()
    engine.store.updateNodePosition('ada1', { x: 77, y: 88 })
    const { nodes, edges } = start
    engine.loadGraph({
      nodes: [...nodes, { id: 'new', position: { x: -300, y: 0 } }],
      edges
    })
    expect(ids(engine)).toEqual(['ada', 'ben', 'new', 'ada1', 'ada2'])
    expect(placeOf(engine, 'ada1')).toEqual({ x: 77, y: 88 })
    expect(edgeIds(engine)).toHaveLength(3)
    expand.close('ada')
    expect(ids(engine)).toEqual(['ada', 'ben', 'new'])
  })

  it('lets the data of the app win and keeps it after closing', async () => {
    const { engine, expand } = show({ load: () => people('ada', 1, 2) })
    expand.open('ada')
    await settle()
    engine.loadGraph({
      nodes: [
        ...start.nodes,
        { id: 'ada1', label: 'Mine', position: { x: 9, y: 9 } }
      ],
      edges: start.edges
    })
    expect(engine.store.getNode('ada1')?.label).toBe('Mine')
    expand.close('ada')
    expect(ids(engine)).toEqual(['ada', 'ben', 'ada1'])
  })

  it('does not bring back what the app removed', async () => {
    const { engine, expand } = show({
      load: () => ({
        nodes: [{ id: 'ben' }, { id: 'cy' }],
        edges: [{ id: 'ada-cy', source: 'ada', target: 'cy' }]
      })
    })
    expand.open('ada')
    await settle()
    engine.loadGraph({ nodes: [start.nodes[0]!], edges: [] })
    expect(ids(engine)).toEqual(['ada', 'cy'])
  })

  it('does not bring back what a person deleted', async () => {
    const { engine, expand } = show({
      load: ({ node: { id } }) => people(id, 1, 2)
    })
    expand.open('ada')
    await settle()
    engine.store.removeNode('ada1')
    expand.open('ben')
    await settle()
    expect(ids(engine)).toEqual(['ada', 'ben', 'ada2', 'ben1', 'ben2'])
    engine.store.removeNode('ben')
    await settle(5)
    expect(expand.getOpened()).toEqual(['ada'])
  })

  it('forgets everything with another graph', async () => {
    const { engine, expand } = show({ load: () => people('ada', 1, 2) })
    expand.open('ada')
    await settle()
    engine.loadGraph({ nodes: [{ id: 'other' }], edges: [] })
    expect(ids(engine)).toEqual(['other'])
    await settle(5)
    expect(expand.getOpened()).toEqual([])
  })

  it('leaves room for opened neighbors when the app adds nodes', async () => {
    const other = {
      id: 'old',
      key: 'old',
      position: { x: 60, y: 0 },
      attributes: {}
    }
    const memory = createGraphPositionMemory()
    const graph: RawGraph = {
      nodes: [
        { id: 'a', position: { x: 0, y: 0 } },
        ...Array.from({ length: 30 }, (_, index) => ({ id: `n${index}` }))
      ],
      edges: Array.from({ length: 30 }, (_, index) => ({
        source: 'a',
        target: `n${index}`
      }))
    }
    const { nodes } = memory.prepare(graph, { otherNodes: [other] })
    for (const { position } of nodes.slice(1))
      expect(Math.hypot(position!.x - 60, position!.y)).toBeGreaterThan(40)
  })
})

describe('around it', () => {
  it('opens and closes with a double click on a node', async () => {
    const { engine } = show({ load: () => people('ada', 1, 1) })
    const press = (x: number) =>
      host.dispatchEvent(
        new MouseEvent('dblclick', { clientX: x, clientY: 300, bubbles: true })
      )
    press(100)
    await settle()
    expect(ids(engine)).toHaveLength(2)
    press(400)
    await settle()
    expect(ids(engine)).toHaveLength(3)
    const { center, zoom } = engine.getViewport()
    expect(center).toEqual({ x: 0, y: 0 })
    expect(zoom).toBe(1)
    // Until then, the new node grows out of this place.
    await settle(600)
    press(400)
    expect(ids(engine)).toHaveLength(2)
  })

  it('offers entries for a context menu', async () => {
    const { engine, expand } = show({ load: () => people('ada', 1, 30) })
    const entries = () =>
      getExpandMenuItems(engine, {
        type: 'node',
        node: engine.store.getNode('ada')!
      })
    expect(entries().map(({ label }) => label)).toEqual(['Show neighbors'])
    entries()[0]!.onSelect()
    expect(entries().map(({ label }) => label)).toEqual(['Stop loading'])
    await settle()
    expect(entries().map(({ label }) => label)).toEqual([
      'Show more neighbors (5)',
      'Hide neighbors'
    ])
    entries()[1]!.onSelect()
    expect(ids(engine)).toHaveLength(2)
    expect(
      getExpandMenuItems(engine, { type: 'canvas', position: { x: 0, y: 0 } })
    ).toEqual([])
    expand()
    expect(entries()).toEqual([])
  })

  it('shows a button only where someone looks', async () => {
    const { engine } = show({
      load: () => people('ada', 1, 1),
      buttons: 'active'
    })
    expect(names()).toEqual([])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: ['ben']
    })
    engine.render()
    expect(names()).toEqual(['Show neighbors: Ben'])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      hoveredNodeId: 'ada'
    })
    engine.render()
    engine.render()
    expect(names()).toContain('Show neighbors: Ada')
  })

  it('moves the camera only for neighbors out of view', async () => {
    const at = (x: number) => ({
      nodes: [{ id: `at${x}`, position: { x, y: 0 } }],
      edges: [{ id: `e${x}`, source: 'ada', target: `at${x}` }]
    })
    const onViewportChange = vi.fn()
    let x = 200
    const { engine, expand } = show({ load: () => at(x), onViewportChange })
    expand.open('ada')
    await settle(700)
    expect(onViewportChange).not.toHaveBeenCalled()
    x = 500
    expand.open('ben')
    await settle(900)
    expect(onViewportChange).toHaveBeenCalledTimes(1)
    const { center, zoom } = engine.getViewport()
    expect(zoom).toBe(1)
    expect(center.x).toBeGreaterThan(100)
    expect(center.x).toBeLessThan(250)
    expect(center.y).toBe(0)
  })

  it('takes part in the history', async () => {
    const element = document.createElement('div')
    document.body.append(element)
    const { engine, expand } = show({
      load: () => people('ada', 1, 30),
      fitToView: false
    })
    const history = attachGraphHistory(element, engine)
    engine.render()
    expand.open('ada')
    await settle()
    engine.render()
    await settle(500)
    expand.open('ada')
    engine.render()
    await settle(500)
    expect(history.getState().steps.map(({ name }) => name)).toEqual([
      'Start',
      'Opened neighbors of Ada',
      'Opened neighbors of Ada'
    ])
    history.back()
    expect(ids(engine)).toHaveLength(27)
    history.back()
    expect(ids(engine)).toHaveLength(2)
    history.goTo(2)
    expect(ids(engine)).toHaveLength(32)
  })

  it('opens nodes from the start, also when they come later', async () => {
    const { engine } = show({
      load: ({ node: { id } }) => people(id, 1, 1),
      defaultOpened: ['ada', 'later']
    })
    await settle()
    expect(ids(engine)).toEqual(['ada', 'ben', 'ada1'])
    engine.loadGraph({
      nodes: [...start.nodes, { id: 'later', position: { x: 0, y: 200 } }],
      edges: start.edges
    })
    await settle()
    expect(ids(engine)).toContain('later1')
  })

  it('leaves the graph of the app behind', async () => {
    const { engine, expand } = show({ load: () => people('ada', 1, 3) })
    expand.open('ada')
    await settle()
    expand()
    expect(ids(engine)).toEqual(['ada', 'ben'])
    expect(all('button,[role="status"]')).toEqual([])
    engine.loadGraph(start)
    const again: GraphExpandHandle = attachGraphExpand(engine, {
      load: () => people('ada', 1, 1)
    })
    expect(() =>
      attachGraphExpand(engine, { load: () => people('ada', 1, 1) })
    ).toThrow('already')
    again()
  })

  it('explains wrong options', () => {
    expect(() => show({ load: undefined! })).toThrow('`load` function')
    expect(() =>
      show({ load: () => people('ada', 1, 1), pageSize: 0 })
    ).toThrow('`pageSize`')
  })
})
