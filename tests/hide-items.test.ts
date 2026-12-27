// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RawGraph } from '@graphspotlight/core'
import {
  attachGraphFilter,
  attachGraphHiddenNote,
  attachGraphNeighborhood,
  attachGraphTimeline,
  captureSavedView,
  createGraphEngine,
  getHideMenuItems,
  groupViewNodeId,
  parseSavedView,
  restoreSavedView,
  type GraphEngine,
  type GraphHiddenItems
} from '@graphspotlight/engine'
import { createCircularLayout } from '@graphspotlight/layouts'

const at = (x: number, y: number) => ({ position: { x, y } })
const chain: RawGraph<{ year: number }> = {
  nodes: [
    { id: 'a', data: { year: 1 }, ...at(0, 0) },
    { id: 'b', data: { year: 2 }, ...at(90, 0) },
    { id: 'c', data: { year: 3 }, ...at(0, 90) },
    { id: 4, data: { year: 4 }, ...at(90, 90) }
  ],
  edges: [
    { id: 'a-b', source: 'a', target: 'b' },
    { id: 'b-c', source: 'b', target: 'c' },
    { id: 'c-4', source: 'c', target: 4 }
  ]
}

let engine: GraphEngine<{ year: number }>
beforeEach(() => {
  engine = createGraphEngine({ graph: chain, layout: createCircularLayout() })
})
afterEach(() => {
  engine.destroy()
  document.body.replaceChildren()
})
const items = () => {
  const { nodes, edges } = engine.viewSnapshot()
  return [...nodes, ...edges].map(({ id }) => id).join(' ')
}
const ALL = 'a b c 4 a-b b-c c-4'

describe('hiding items', () => {
  it('hides, shows only some, shows all and undoes each step', () => {
    const camera = engine.getViewport()
    const changes: GraphHiddenItems[] = []
    engine.onLifecycle('hidden:changed', (event) =>
      changes.push(event.hiddenItems)
    )
    expect(engine.hideItems({ nodeIds: ['a'], edgeIds: ['c-4'] })).toBe(true)
    expect(items()).toBe('b c 4 b-c')
    expect(engine.hideItems({ nodeIds: ['a'] })).toBe(false)
    expect(engine.showOnlyItems({ nodeIds: ['c', '4'] })).toBe(true)
    // An edge that was hidden on purpose stays hidden.
    expect(items()).toBe('c 4')
    expect(engine.showAllItems()).toBe(true)
    expect(items()).toBe(ALL)
    expect(engine.showAllItems()).toBe(false)

    expect(engine.undoHide()).toBe(true)
    expect(items()).toBe('c 4')
    engine.undoHide()
    expect(items()).toBe('b c 4 b-c')
    engine.undoHide()
    expect(items()).toBe(ALL)
    expect(engine.canUndoHide()).toBe(false)
    expect(engine.undoHide()).toBe(false)

    expect(changes).toHaveLength(6)
    expect(changes[0]).toEqual({ nodeIds: ['a'], edgeIds: ['c-4'] })
    expect(engine.getViewport()).toEqual(camera)
    expect(engine.viewSnapshot().nodes[0]!.position).toEqual({ x: 0, y: 0 })
  })

  it('keeps an edge with both ends, and shows what arrives later', () => {
    engine.store.addEdge({ id: 'second', source: 'a', target: 'b' })
    engine.showOnlyItems({ edgeIds: ['a-b'] })
    expect(items()).toBe('a b a-b')
    engine.store.addNode({ id: 'new' })
    expect(items()).toBe('a b new a-b')
    expect(engine.showOnlyItems({})).toBe(false)
    expect(() => engine.hideItems({ nodeIds: 'a' as never })).toThrow(TypeError)
  })

  it('hides all members of a closed or open group, and merged edges', () => {
    const groups = [
      { id: 'g', nodeIds: ['a'] },
      { id: 'inner', parentId: 'g', nodeIds: ['b'] }
    ]
    engine.setViewGroups({ groups, collapsedGroupIds: ['g'] })
    engine.hideItems({ nodeIds: [groupViewNodeId('g')] })
    expect(items()).toBe('c 4 c-4')
    expect(engine.getHiddenItems().nodeIds).toEqual(['a', 'b'])
    engine.setViewGroups({ groups, collapsedGroupIds: [] })
    expect(items()).toBe('c 4 c-4')
    engine.undoHide()
    engine.setViewGroups({ groups, collapsedGroupIds: ['g'] })
    const merged = engine
      .viewSnapshot()
      .edges.find(({ target }) => target === 'c')!
    engine.hideItems({ edgeIds: [merged.id] })
    expect(engine.getHiddenItems()).toEqual({ nodeIds: [], edgeIds: ['b-c'] })
  })

  it('works with a filter, a timeline and a neighborhood', () => {
    const filter = attachGraphFilter(document.createElement('div'), engine, {
      facets: [{ label: 'Year', nodeValue: ({ data }) => data?.year }],
      defaultHidden: { Year: ['1'] }
    })
    const timeline = attachGraphTimeline(
      document.createElement('div'),
      engine,
      {
        nodeTime: ({ data }) => data?.year
      }
    )
    engine.hideItems({ nodeIds: ['c'] })
    expect(items()).toBe('b 4')
    timeline.setTime(3)
    expect(items()).toBe('b')
    timeline()
    filter()
    expect(items()).toBe('a b 4 a-b')
    // Steps do not lead through a hidden node.
    attachGraphNeighborhood(engine, {
      nodeId: 'a',
      steps: 5,
      fitToView: false
    })
    expect(items()).toBe('a b a-b')
  })

  it('lets a layout place the hidden items too', async () => {
    engine.hideItems({ nodeIds: ['a'] })
    const before = engine.snapshot().nodes[0]!.position
    await engine.runLayout().finished
    await new Promise((resolve) => setTimeout(resolve))
    expect(items()).toBe('b c 4 b-c c-4')
    expect(engine.snapshot().nodes[0]!.position).not.toEqual(before)
  })

  it('stays with saved views, also with those from before', () => {
    const plain = captureSavedView(engine)
    expect(plain).not.toHaveProperty('hiddenItems')
    engine.hideItems({ nodeIds: ['a', 4] })
    const saved = JSON.parse(JSON.stringify(captureSavedView(engine))) as object
    restoreSavedView(engine, plain)
    expect(items()).toBe(ALL)
    engine.store.removeNode('a')
    const result = restoreSavedView(engine, saved)
    expect(items()).toBe('b c b-c')
    expect(result.missingNodeIds).toContain('a')
    expect(engine.getHiddenItems().nodeIds).toEqual([4])
    expect(engine.canUndoHide()).toBe(false)
    expect(() =>
      parseSavedView({ ...saved, hiddenItems: { nodeIds: [true] } })
    ).toThrow('hiddenItems')
  })
})

describe('menu entries and note', () => {
  const entries = (target: Parameters<typeof getHideMenuItems>[1]) =>
    getHideMenuItems(engine, target as never)
  const node = (key: string) => ({
    type: 'node' as const,
    node: engine.snapshot().nodes.find((item) => item.key === key)!
  })
  const canvas = { type: 'canvas', position: { x: 0, y: 0 } } as const

  it('offers the item, or the selection that it belongs to', () => {
    expect(entries(canvas)).toEqual([])
    engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
    expect(entries(node('c')).map(({ label }) => label)).toEqual([
      'Hide',
      'Show only this'
    ])
    const [hide, only] = entries(node('a'))
    expect([hide!.label, only!.label]).toEqual([
      'Hide 2 selected',
      'Show only 2 selected'
    ])
    only!.onSelect()
    expect(items()).toBe('a b a-b')
    expect(entries(canvas).map(({ label }) => label)).toEqual([
      'Undo hiding',
      'Show all'
    ])
    entries(canvas)[1]!.onSelect()
    entries(node('c'))[0]!.onSelect()
    // A selected node that is hidden does not count.
    engine.hideItems({ nodeIds: ['b'] })
    expect(entries(node('a'))[0]!.label).toBe('Hide')
  })

  it('shows the count with working buttons while something is hidden', () => {
    const element = document.createElement('div')
    element.style.color = 'red'
    document.body.append(element)
    const changed = vi.fn()
    const note = attachGraphHiddenNote(element, engine, {
      onHiddenItemsChange: changed
    })
    expect(element.style.display).toBe('none')
    engine.hideItems({ nodeIds: ['a'] })
    engine.hideItems({ nodeIds: ['b'] })
    expect(element.querySelector('[role="status"]')!.textContent).toBe(
      '2 hidden'
    )
    const [undo, showAll] = element.querySelectorAll('button')
    undo!.click()
    expect(items()).toBe('b c 4 b-c c-4')
    note.update({ labels: { hidden: (count) => `${count} weg` } })
    expect(element.textContent).toContain('1 weg')
    showAll!.click()
    expect(items()).toBe(ALL)
    expect(element.style.display).toBe('none')
    expect(changed).toHaveBeenCalledTimes(3)
    note()
    expect(element.outerHTML).toBe('<div style="color: red;"></div>')
  })

  it('counts what filters take away, but not what a closed group holds', () => {
    // The note looks at the view after each drawn frame.
    const engine = createGraphEngine({
      graph: {
        nodes: ['a', 'b', 'c', 'd'].map((id, x) => ({
          id,
          position: { x, y: 0 }
        })),
        edges: []
      },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render() {},
        pick: () => null
      }
    })
    engine.mount(document.createElement('div'))
    const element = document.createElement('div')
    const note = attachGraphHiddenNote(element, engine, { filtered: true })
    const text = () => {
      engine.render()
      return element.style.display === 'none'
        ? null
        : element.querySelector('[role="status"]')!.textContent
    }
    const buttons = () =>
      Array.from(element.querySelectorAll('button')).filter(
        ({ hidden }) => !hidden
      ).length
    const total = engine.snapshot().nodes.length
    engine.setViewGroups({
      groups: [{ id: 'g', nodeIds: ['a', 'b'] }],
      collapsedGroupIds: ['g']
    })
    expect(text()).toBeNull()
    engine.setViewFilters([
      { id: 'no-a', kind: 'node-filter', predicate: ({ id }) => id !== 'a' }
    ])
    expect(text()).toBe(`1 of ${String(total)} nodes filtered out`)
    expect(buttons()).toBe(0)
    engine.hideItems({ nodeIds: ['c'] })
    expect(text()).toBe(`1 of ${String(total)} nodes filtered out · 1 hidden`)
    expect(buttons()).toBe(2)
    note.update({
      filtered: true,
      labels: { filtered: (count, all) => `${count} von ${all} fehlen` }
    })
    expect(text()).toContain(`1 von ${String(total)} fehlen`)
    engine.setViewFilters([])
    expect(text()).toBe('1 hidden')
    note.update({})
    engine.showAllItems()
    expect(text()).toBeNull()
  })
})
