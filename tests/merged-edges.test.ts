// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import {
  attachGraphDescription,
  attachGraphDetails,
  attachGraphHistory,
  attachGraphMergedEdges,
  attachGraphSearch,
  attachGraphStylePicker,
  bridgeHiddenNodes,
  captureSavedView,
  createGraphEngine,
  getHideMenuItems,
  getMergeMenuItems,
  groupViewNodeId,
  restoreSavedView,
  type GraphEngine,
  type GraphMenuTarget,
  type GraphMergedEdgesOptions
} from '@graphspotlight/engine'
import {
  Graph,
  GraphMergedEdges,
  type GraphMergedEdgesRef
} from '@graphspotlight/react'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

interface Payment {
  readonly kind: 'card' | 'transfer'
  readonly sum?: number
}
const pay = (
  id: string,
  source: string,
  target: string,
  kind: Payment['kind'],
  sum: number,
  label = 'pays'
) => ({ id, source, target, label, data: { kind, sum } })

const payments: RawGraph<unknown, Payment> = {
  nodes: [
    { id: 'ada', label: 'Ada', position: { x: 0, y: 0 } },
    { id: 'ben', label: 'Ben', position: { x: 300, y: 0 } },
    { id: 'cem', label: 'Cem', position: { x: 300, y: 200 } }
  ],
  edges: [
    pay('p1', 'ada', 'ben', 'card', 10),
    pay('p2', 'ada', 'ben', 'transfer', 80),
    pay('back', 'ben', 'ada', 'card', 5),
    pay('p3', 'ada', 'ben', 'card', 10),
    pay('one', 'ben', 'cem', 'transfer', 400)
  ]
}

let host: HTMLElement
const engines: GraphEngine<unknown, Payment>[] = []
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

function mount(graph = payments) {
  const engine = createGraphEngine<unknown, Payment>({
    graph,
    renderer: new CanvasGraphRenderer(),
    viewport: createViewport({ width: 800, height: 600 })
  })
  engines.push(engine)
  engine.mount(host)
  return engine
}
function show(options?: GraphMergedEdgesOptions<Payment>, graph = payments) {
  const engine = mount(graph)
  const merged = attachGraphMergedEdges(engine, options)
  return { engine, merged }
}
const lines = (engine: GraphEngine<unknown, Payment>) =>
  engine
    .viewSnapshot()
    .edges.map(({ source, target, label }) => `${source}>${target} ${label}`)
const lineOf = (engine: GraphEngine<unknown, Payment>, edgeId: string) =>
  [...engine.viewSnapshot().mergedEdges!.values()].find(({ edges }) =>
    edges.some(({ id }) => id === edgeId)
  )!
const drawn = (engine: GraphEngine<unknown, Payment>) => {
  const render = vi.spyOn(CanvasGraphRenderer.prototype, 'render')
  engine.render()
  return render.mock.lastCall![0]
}
const widths = (engine: GraphEngine<unknown, Payment>) =>
  drawn(engine).edges.map((edge) => edge.style.strokeWidth)
const targetOf = (
  engine: GraphEngine<unknown, Payment>,
  id: GraphId
): GraphMenuTarget<unknown, Payment> => ({
  type: 'edge',
  edge: engine.viewSnapshot().edges.find((edge) => edge.id === id)!,
  source: undefined,
  target: undefined
})

describe('edges between the same two nodes', () => {
  it('are one line for each direction and stay in the graph', () => {
    const { engine, merged } = show()
    expect(lines(engine)).toEqual([
      'ada>ben pays ×3',
      'ben>ada pays',
      'ben>cem pays'
    ])
    expect(engine.snapshot().edges).toHaveLength(5)
    const line = lineOf(engine, 'p2')
    expect(line).toMatchObject({ amount: 3, isOpen: false })
    expect(line.edges.map(({ id }) => id)).toEqual(['p1', 'p2', 'p3'])
    const [wide, plain] = widths(engine)
    expect(wide).toBeGreaterThan(plain!)
    merged()
    expect(engine.viewSnapshot().edges).toHaveLength(5)
    expect(engine.viewSnapshot().mergedEdges).toBeUndefined()
  })

  it('only count as shared text when all have the same', () => {
    const { engine } = show(undefined, {
      ...payments,
      edges: [
        pay('a', 'ada', 'ben', 'card', 1, 'pays'),
        pay('b', 'ada', 'ben', 'card', 1, 'owes')
      ]
    })
    expect(lines(engine)).toEqual(['ada>ben ×2'])
  })

  it('join both ways without a direction, and loops too', () => {
    const edge = (id: string, source: string, target: string) => ({
      id,
      source,
      target,
      directed: false
    })
    const { engine } = show(undefined, {
      nodes: payments.nodes,
      edges: [
        edge('a', 'ben', 'ada'),
        edge('b', 'ada', 'ben'),
        edge('c', 'cem', 'cem'),
        edge('d', 'cem', 'cem')
      ]
    })
    expect(lines(engine)).toEqual(['ada>ben ×2', 'cem>cem ×2'])
  })

  it('do not mix up nodes whose names run into each other', () => {
    const { engine } = show(undefined, {
      nodes: ['a', 'a>', 'b', '>b', '1', 1.5].map((id) => ({ id })),
      edges: [
        { id: 'x', source: 'a', target: '>b' },
        { id: 'y', source: 'a>', target: 'b' }
      ]
    })
    expect(engine.viewSnapshot().edges).toHaveLength(2)
  })

  it('split by a value, and its type counts', () => {
    const { engine, merged } = show({ by: (edge) => edge.data?.kind })
    expect(lines(engine)).toEqual([
      'ada>ben pays ×2',
      'ada>ben pays',
      'ben>ada pays',
      'ben>cem pays'
    ])
    expect(lineOf(engine, 'p1').value).toBe('card')
    merged.update({ by: ({ id }) => (id === 'p1' ? 1 : '1') })
    expect(lineOf(engine, 'p2').edges.map(({ id }) => id)).toEqual(['p2', 'p3'])
  })

  it('get wider with an amount, single ones too', () => {
    const { engine, merged } = show({
      amount: (edge) => edge.data?.sum,
      label: ({ amount }) => `${amount} €`,
      data: ({ amount }) => ({ kind: 'card', sum: amount })
    })
    expect(lines(engine)).toEqual([
      'ada>ben 100 €',
      'ben>ada 5 €',
      'ben>cem 400 €'
    ])
    const [three, small, large] = widths(engine)
    expect(large).toBe(8)
    expect(three).toBeCloseTo(1.5 + 6.5 / 2)
    expect(small).toBeLessThan(three!)
    expect(engine.viewSnapshot().edges[0]!.data).toEqual({
      kind: 'card',
      sum: 100
    })
    // Its own width comes first, and nothing else about it changes.
    expect(engine.store.getEdge('one')!.label).toBe('pays')
    merged.update({ amount: (edge) => edge.data?.sum, showAmount: false })
    expect(new Set(widths(engine)).size).toBe(1)
  })

  it('stay on their own below a number', () => {
    const { engine, merged } = show({ minEdges: 4 })
    expect(engine.viewSnapshot().edges).toHaveLength(5)
    // Without merged lines, the graph draws as if nobody had asked.
    expect(engine.viewSnapshot().mergedEdges).toBeUndefined()
    expect(() => merged.update({ minEdges: 1 })).toThrow(/whole number from 2/)
    const onError = vi.fn()
    merged.update({
      amount: () => -1,
      onError
    })
    expect(String(onError.mock.calls[0])).toMatch(/edge "p1".*from 0.*-1/)
    expect(engine.getViewState().status).toBe('current')
  })

  it('follow new data and keep the ids of their lines', () => {
    const { engine } = show()
    const { id } = lineOf(engine, 'p1')
    engine.setInteractionState({ selectedEdgeIds: ['p2'] })
    const single = engine.viewSnapshot().edges[2]
    engine.store.addEdge(pay('p4', 'ada', 'ben', 'card', 1))
    expect(lines(engine)[0]).toBe('ada>ben pays ×4')
    expect(lineOf(engine, 'p4').id).toBe(id)
    expect(engine.viewSnapshot().edges[2]).toBe(single)
    for (const edge of ['p1', 'p2', 'p4']) engine.store.removeEdge(edge)
    expect(engine.viewSnapshot().mergedEdges).toBeUndefined()
    expect(engine.viewSnapshot().edges).toHaveLength(3)
  })

  it('cost nothing new while nodes only move', () => {
    const { engine } = show()
    const before = engine.viewSnapshot()
    engine.updateNodePosition('ada', { x: 5, y: 5 })
    const after = engine.viewSnapshot()
    expect(after.nodes[0]!.position).toEqual({ x: 5, y: 5 })
    after.edges.forEach((edge, index) => expect(edge).toBe(before.edges[index]))
    expect(after.mergedEdges).toBe(before.mergedEdges)
    expect(after.provenance).toBe(before.provenance)
    expect(after.view).toEqual(before.view)
  })

  it('light up with an edge that they stand for', () => {
    const { engine } = show()
    engine.setInteractionState({ highlightedEdgeIds: ['p2'] })
    const { id } = lineOf(engine, 'p2')
    expect(drawn(engine).interaction.highlightedEdgeIds).toEqual([id])
  })
})

describe('one line for both directions', () => {
  const heads = (engine: GraphEngine<unknown, Payment>) =>
    drawn(engine).edges.map(
      ({ directed, sourceKey, targetKey, style: { arrow } }) =>
        `${arrow.both ? '<' : ''}${directed ? '>' : ''} ${sourceKey} ${targetKey}`
    )

  it('has an arrowhead at each end that an edge leads to', () => {
    const { engine, merged } = show({ bothWays: true })
    expect(lines(engine)).toEqual(['ada>ben pays ×4', 'ben>cem pays'])
    expect(heads(engine)).toEqual(['< ada ben', '> ben cem'])
    const line = lineOf(engine, 'back')
    expect(line.edges.map(({ id }) => id)).toEqual(['p1', 'p2', 'back', 'p3'])
    // It keeps its id when only one direction is left, also the other one.
    engine.store.removeEdge('back')
    expect(heads(engine)[0]).toBe('> ada ben')
    engine.store.applyBatch([
      ...['p1', 'p2', 'p3'].map((id) => ({
        type: 'remove-edge' as const,
        id
      })),
      ...['b1', 'b2'].map((id) => ({
        type: 'add-edge' as const,
        edge: pay(id, 'ben', 'ada', 'card', 1)
      }))
    ])
    expect(heads(engine)).toContain('> ben ada')
    expect(lineOf(engine, 'b1').id).toBe(line.id)
    merged.update({})
    expect(lineOf(engine, 'b1').id).not.toBe(line.id)
  })

  it('works with values, amounts and labels for each direction', () => {
    const { engine } = show({
      bothWays: true,
      by: (edge) => edge.data?.kind,
      amount: (edge) => edge.data?.sum,
      label: ({ edges }) =>
        ['ada', 'ben']
          .map((id) => edges.filter(({ source }) => source === id).length)
          .join(' / ')
    })
    expect(lines(engine)).toEqual([
      'ada>ben 2 / 1',
      'ada>ben 1 / 0',
      'ben>cem 0 / 1'
    ])
    expect(lineOf(engine, 'back').amount).toBe(25)
    expect(heads(engine)).toEqual(['< ada ben', '> ada ben', '> ben cem'])
  })

  it('opens into edges with their own direction', () => {
    const { engine, merged } = show({ bothWays: true })
    merged.open('back')
    expect(heads(engine)).toEqual([
      '> ada ben',
      '> ada ben',
      '> ben ada',
      '> ada ben',
      '> ben cem'
    ])
    merged.close('p1')
    expect(heads(engine)).toHaveLength(2)
  })

  it('joins the lines of a closed group', () => {
    const { engine } = show({ bothWays: true })
    engine.setViewGroups({
      groups: [{ id: 'rest', nodeIds: ['ben', 'cem'] }],
      collapsedGroupIds: ['rest']
    })
    const rest = groupViewNodeId('rest')
    expect(heads(engine)).toEqual([`< ada ${rest}`])
    const { edges, provenance } = engine.viewSnapshot()
    expect(edges[0]!.label).toBe('pays ×4')
    expect(provenance.edges[0]!.sourceEdgeKeys).toEqual([
      'p1',
      'p2',
      'p3',
      'back'
    ])
  })

  it('says in the details where each edge leads', () => {
    const { engine } = show({ bothWays: true })
    const panel = document.createElement('div')
    attachGraphDetails(panel, engine)
    engine.setInteractionState({
      selectedEdgeIds: [lineOf(engine, 'back').id]
    })
    engine.render()
    expect(panel.textContent).toContain('Ben → Ada · card · 5')
    expect(panel.textContent).toContain('Ada → Ben · transfer · 80')
  })
})

describe('together with other parts', () => {
  it('leaves filtered edges out', () => {
    const { engine } = show()
    engine.setViewFilters([
      {
        id: 'cards',
        kind: 'edge-filter',
        predicate: (edge) => edge.data?.kind === 'card'
      }
    ])
    expect(lines(engine)).toEqual(['ada>ben pays ×2', 'ben>ada pays'])
  })

  it('hides all edges of a line', () => {
    const { engine } = show()
    const { id } = lineOf(engine, 'p1')
    void getHideMenuItems(engine, targetOf(engine, id))[0]!.onSelect?.()
    expect(lines(engine)).toEqual(['ben>ada pays', 'ben>cem pays'])
    engine.undoHide()
    expect(lines(engine)[0]).toBe('ada>ben pays ×3')
  })

  it('merges between open nodes and counts the edges of closed groups', () => {
    const { engine } = show()
    const groups = [{ id: 'rest', nodeIds: ['cem'] }]
    engine.setViewGroups({ groups, collapsedGroupIds: ['rest'] })
    const { edges, provenance } = engine.viewSnapshot()
    expect(edges.map(({ target }) => target)).toEqual([
      'ben',
      'ada',
      groupViewNodeId('rest')
    ])
    expect(
      provenance.edges.map(({ sourceEdgeKeys }) => sourceEdgeKeys)
    ).toEqual([['p1', 'p2', 'p3'], ['back'], ['one']])
    engine.setViewGroups({ groups, collapsedGroupIds: [] })
    expect(lines(engine)).toHaveLength(3)
    // The members of a group can change while everything keeps its name.
    engine.setViewGroups({ groups: [{ id: 'rest', nodeIds: ['ben'] }] })
    expect(engine.viewSnapshot().groups![0]!.visibleNodeKeys).toEqual(['ben'])
  })

  it('shows how much goes to a closed group', () => {
    const { engine, merged } = show()
    const groups = [{ id: 'rest', nodeIds: ['ben', 'cem'] }]
    engine.setViewGroups({ groups, collapsedGroupIds: ['rest'] })
    const rest = groupViewNodeId('rest')
    expect(lines(engine)).toEqual([`ada>${rest} pays ×3`, `${rest}>ada pays`])
    const [wide, thin] = widths(engine)
    expect(wide).toBeGreaterThan(thin!)
    const { edges } = engine.viewSnapshot()
    // The group opens it, not the line.
    merged.open(edges[0]!.id)
    expect(merged.getOpened()).toEqual([])

    merged.update({
      amount: ({ data }) => data?.sum,
      label: ({ amount }) => `${amount} €`
    })
    expect(lines(engine)).toEqual([`ada>${rest} 100 €`, `${rest}>ada 5 €`])
    // An amount inside changes, and the line follows.
    engine.store.updateEdgeData('p1', { kind: 'card', sum: 30 })
    expect(lines(engine)[0]).toBe(`ada>${rest} 120 €`)
  })

  it('leaves edges through hidden nodes as they are', () => {
    const { engine } = show()
    engine.setViewProjection(bridgeHiddenNodes())
    engine.hideItems({ nodeIds: ['ben'] })
    const { edges } = engine.viewSnapshot()
    expect(edges).toHaveLength(1)
    expect(edges[0]).toMatchObject({ source: 'ada', target: 'cem' })
    engine.showAllItems()
    expect(lines(engine)[0]).toBe('ada>ben pays ×3')
  })

  it('can be captured and restored with a saved view', () => {
    const { engine } = show()
    const { id } = lineOf(engine, 'p1')
    engine.setInteractionState({ selectedEdgeIds: [id] })
    const saved = captureSavedView(engine, { graphIdentity: 'payments' })
    engine.setInteractionState({ selectedEdgeIds: [] })
    restoreSavedView(engine, saved, { graphIdentity: 'payments' })
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([id])
    expect(lines(engine)).toHaveLength(3)
  })

  it('is a step in the history', async () => {
    const { engine, merged } = show()
    engine.render()
    const history = attachGraphHistory(document.createElement('div'), engine)
    engine.render()
    merged.open('p1')
    engine.render()
    const names = () => history.getState().steps.map(({ name }) => name)
    expect(names().at(-1)).toBe('Showed the edges Ada → Ben')
    history.back()
    expect(merged.getOpened()).toEqual([])
    expect(lines(engine)).toHaveLength(3)
  })
})

describe('opening a line', () => {
  it('shows each edge and merges them again', () => {
    const onOpenedChange = vi.fn()
    const { engine, merged } = show({ onOpenedChange })
    const { id } = lineOf(engine, 'p1')
    merged.open('p2')
    expect(engine.viewSnapshot().edges.map(({ id }) => id)).toEqual([
      'p1',
      'p2',
      'p3',
      'back',
      'one'
    ])
    expect(onOpenedChange).toHaveBeenLastCalledWith([id])
    // It stays open when edges come.
    engine.store.addEdge(pay('p4', 'ada', 'ben', 'card', 1))
    expect(engine.viewSnapshot().edges).toHaveLength(6)
    merged.close('p4')
    expect(lines(engine)[0]).toBe('ada>ben pays ×4')
    merged.open('one')
    expect(merged.getOpened()).toEqual([])
    expect(onOpenedChange).toHaveBeenCalledTimes(2)
  })

  it('works with a double click', () => {
    const { engine, merged } = show()
    engine.setViewport(
      createViewport({ width: 800, height: 600, center: { x: 150, y: 0 } })
    )
    engine.render()
    const { id } = lineOf(engine, 'p1')
    const edges = { p1: 'p1', line: id }
    const click = (edgeId: string) => {
      const edge = engine
        .viewSnapshot()
        .edges.find((edge) => edge.id === edgeId)!
      vi.spyOn(engine, 'pick').mockReturnValue({
        type: 'edge',
        edgeId: edge.id,
        edge
      } as never)
      host.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    }
    click(edges.line)
    expect(merged.getOpened()).toEqual([id])
    click(edges.p1)
    expect(merged.getOpened()).toEqual([])
    merged.update({ doubleClick: false })
    click(edges.line)
    expect(merged.getOpened()).toEqual([])
  })

  it('is found by a search, described and colored', async () => {
    const { engine } = show()
    const search = document.createElement('div')
    const picker = document.createElement('div')
    host.append(search, picker)
    attachGraphSearch(search, engine, {
      edges: true,
      searchText: (item) => (item.type === 'edge' ? String(item.edge.id) : '')
    })
    const input = search.querySelector('input')!
    input.value = 'p2'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    search.querySelector<HTMLElement>('[role="option"]')!.click()
    const { id } = lineOf(engine, 'p2')
    expect(engine.getInteractionState().selectedEdgeIds).toEqual([id])

    const text = document.createElement('div')
    attachGraphDescription(text, engine)
    await vi.waitFor(() =>
      expect(text.textContent).toContain('3 nodes and 5 edges')
    )

    engine.setInteractionState({ selectedEdgeIds: [] })
    attachGraphStylePicker(picker, engine, {
      fields: [{ label: 'Label', edgeValue: (edge) => edge.label }],
      defaultColorBy: 'Label'
    })
    const { edges } = drawn(engine)
    expect(edges[0]!.style.stroke).toBe(edges[1]!.style.stroke)
    expect(edges[0]!.style.stroke).not.toBe(engine.getTheme().edge.stroke)
  })

  it('has entries for a menu', () => {
    const { engine, merged } = show()
    const { id } = lineOf(engine, 'p1')
    const canvas = { type: 'canvas', position: { x: 0, y: 0 } } as const
    expect(getMergeMenuItems(engine, canvas)).toEqual([])
    expect(getMergeMenuItems(engine, targetOf(engine, 'one'))).toEqual([])
    const [open] = getMergeMenuItems(engine, targetOf(engine, id))
    expect(open!.label).toBe('Show 3 edges')
    void open!.onSelect?.()
    const [close] = getMergeMenuItems(engine, targetOf(engine, 'p1'), {
      close: 'Zusammenfassen'
    })
    expect(close!.label).toBe('Zusammenfassen')
    void getMergeMenuItems(engine, canvas)[0]!.onSelect?.()
    expect(merged.getOpened()).toEqual([])
    merged()
    expect(getMergeMenuItems(engine, targetOf(engine, 'p1'))).toEqual([])
  })

  it('starts with the lines that were open before', () => {
    const { engine, merged } = show()
    merged.open('p1')
    const defaultOpened = merged.getOpened()
    merged()
    attachGraphMergedEdges(engine, { defaultOpened })
    expect(engine.viewSnapshot().edges).toHaveLength(5)
  })

  it('leads from the details of a line to each edge', () => {
    const { engine, merged } = show()
    const panel = document.createElement('div')
    host.append(panel)
    attachGraphDetails(panel, engine)
    engine.setInteractionState({
      selectedEdgeIds: [lineOf(engine, 'p1').id]
    })
    engine.render()
    expect(panel.textContent).toContain('Edges (3)')
    const rows = [...panel.querySelectorAll('button')]
    const row = rows.find(({ textContent }) => textContent === 'transfer · 80')!
    row.click()
    expect(merged.getOpened()).toHaveLength(1)
    expect(engine.getInteractionState().selectedEdgeIds).toEqual(['p2'])
    engine.render()
    expect(panel.textContent).not.toContain('Edges (')
  })
})

it('refuses a second one and an engine without a page', () => {
  const { engine } = show()
  expect(() => attachGraphMergedEdges(engine)).toThrow(/merged already/)
  const unmounted = createGraphEngine({ graph: payments })
  expect(() => attachGraphMergedEdges(unmounted)).toThrow(/Mount the engine/)
})

it('is a component that stays calm with inline functions', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const root = createRoot(host)
  const merged: { current: GraphMergedEdgesRef | null } = { current: null }
  let engine!: GraphEngine<unknown, Payment>
  const render = (minEdges?: number) =>
    act(async () =>
      root.render(
        createElement(
          Graph<unknown, Payment>,
          {
            graph: payments,
            layout: null,
            onReady: (view) => {
              engine = view.getEngine()!
            }
          },
          minEdges &&
            createElement(GraphMergedEdges<unknown, Payment>, {
              ref: merged,
              minEdges,
              label: ({ edges }) => `${edges.length} payments`
            })
        )
      )
    )
  await render(2)
  expect(lines(engine)[0]).toBe('ada>ben 3 payments')
  const changed = vi.fn()
  engine.onLifecycle('view:changed', changed)
  const before = engine.viewSnapshot()
  await render(2)
  expect(engine.viewSnapshot()).toBe(before)
  expect(changed).not.toHaveBeenCalled()
  await act(async () => merged.current!.open('p1'))
  expect(merged.current!.getOpened()).toHaveLength(1)
  await act(async () => merged.current!.close())
  await render()
  expect(engine.viewSnapshot().edges).toHaveLength(5)
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})
