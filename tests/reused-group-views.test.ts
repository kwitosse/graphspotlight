// @vitest-environment happy-dom
/**
 * Opening a group in a large graph reuses what did not change. The view must
 * still be the one that a new engine shows.
 */
import {
  createGraphEngine,
  startInitialLayout,
  type GraphViewGroup,
  type GraphViewSnapshot
} from '@graphspotlight/engine'
import { afterEach, describe, expect, it, vi } from 'vitest'

function random(seed: number) {
  return (below: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % below
  }
}

const NODES = 60

function createGraph(pick: (below: number) => number, count = NODES) {
  return {
    nodes: Array.from({ length: count }, (_, id) => ({
      id,
      position: { x: pick(500), y: pick(500) }
    })),
    edges: Array.from({ length: 2 * count }, (_, id) => ({
      id: `e${id}`,
      source: pick(count),
      target: pick(count),
      directed: pick(2) === 0
    }))
  }
}

/** Four teams in two departments. Some nodes belong to a department only. */
function createGroups(members: (node: number) => number): GraphViewGroup[] {
  const inside = (group: number) =>
    Array.from({ length: NODES }, (_, node) => node).filter(
      (node) => members(node) === group
    )
  return [
    { id: 'd0', nodeIds: inside(0), showAmount: true },
    { id: 'd1', nodeIds: inside(1), showAmount: true },
    ...[2, 3, 4, 5].map((group) => ({
      id: `t${group}`,
      parentId: `d${group % 2}`,
      nodeIds: inside(group),
      showAmount: group < 4
    }))
  ]
}

/** All but the places, because closed groups remember where they were. */
const parts = ({ nodes, edges, provenance, groups }: GraphViewSnapshot) => ({
  nodes: nodes.map((node) => ({ ...node, position: null, needsLayout: true })),
  edges,
  provenance,
  groups
})

describe('views of groups that reuse the last one', () => {
  it.each([1, 2, 3, 4, 5, 6])(
    'shows what a new engine shows, series %i',
    (seed) => {
      const pick = random(seed * 7919)
      let graph = createGraph(pick)
      let groups = createGroups((node) => node % 7)
      let hidden = -1
      const engine = createGraphEngine({ graph, viewGroups: { groups } })
      for (let step = 0; step < 25; step++) {
        const kind = pick(6)
        if (kind === 0) {
          const id = pick(NODES - 3)
          const position = { x: pick(500), y: pick(500) }
          graph = {
            ...graph,
            nodes: graph.nodes.map((node) =>
              node.id === id ? { id, position } : node
            )
          }
          engine.store.updateNodePositions([{ id, position }])
        } else if (kind === 1) {
          graph = createGraph(pick, NODES - pick(3))
          engine.loadGraph(graph)
        } else if (kind === 2) {
          const shift = pick(7)
          groups = createGroups((node) => (node + shift) % 7)
        } else if (kind === 3) {
          hidden = pick(3) - 1
        }
        const viewFilters =
          hidden < 0
            ? []
            : [
                {
                  id: 'some',
                  kind: 'node-filter' as const,
                  predicate: ({ id }: { id: unknown }) =>
                    Number(id) % 5 !== hidden
                }
              ]
        const viewGroups = {
          groups,
          collapsedGroupIds: groups
            .filter(() => pick(2) === 0)
            .map(({ id }) => id)
        }
        engine.setViewFilters(viewFilters)
        expect(engine.setViewGroups(viewGroups).ok).toBe(true)
        const fresh = createGraphEngine({ graph, viewFilters, viewGroups })
        expect(parts(engine.viewSnapshot())).toEqual(
          parts(fresh.viewSnapshot())
        )
        fresh.destroy()
      }
      engine.destroy()
    }
  )

  it('keeps the edges between groups that stay closed', () => {
    const groups = createGroups((node) => node % 6).slice(0, 2)
    const others = [2, 3].map((group) => ({
      id: `t${group}`,
      nodeIds: Array.from({ length: 10 }, (_, at) => at * 6 + group)
    }))
    const all = [...groups, ...others]
    const engine = createGraphEngine({
      graph: createGraph(random(5)),
      viewGroups: { groups: all, collapsedGroupIds: all.map(({ id }) => id) }
    })
    const between = () =>
      new Map(
        engine
          .viewSnapshot()
          .edges.filter(
            ({ sourceKey, targetKey }) =>
              sourceKey.includes('"d') && targetKey.includes('"d')
          )
          .map((edge) => [edge.key, edge.attributes])
      )
    const before = between()
    expect(before.size).toBeGreaterThan(0)
    engine.setViewGroups({
      groups: all,
      collapsedGroupIds: ['d0', 'd1', 't2']
    })
    for (const [key, attributes] of between())
      expect(attributes).toBe(before.get(key))

    const { edges, provenance } = engine.viewSnapshot()
    engine.store.updateNodePositions([{ id: 3, position: { x: 9, y: 9 } }])
    expect(engine.viewSnapshot().edges).toEqual(edges)
    expect(engine.viewSnapshot().provenance.edges[0]).toBe(provenance.edges[0])
    engine.destroy()
  })
})

describe('a graph that waits for its layout', () => {
  afterEach(() => vi.restoreAllMocks())

  it('is not drawn while nobody can see it, and once it is ready', async () => {
    const drawn: boolean[] = []
    const frames: (() => void)[] = []
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'a' }, { id: 'b' }], edges: [] },
      renderScheduler: {
        schedule: (callback) => frames.push(() => callback()),
        cancel: () => {}
      },
      renderer: {
        mount() {},
        unmount() {},
        resize() {},
        render: ({ nodes }) =>
          void drawn.push(nodes.every(({ needsLayout }) => !needsLayout)),
        pick: () => null
      }
    })
    engine.mount(document.createElement('div'))
    const run = startInitialLayout(engine)!
    engine.refreshView()
    for (const frame of frames.splice(0)) frame()
    drawn.length = 0
    engine.setTheme({ backgroundColor: '#ffffff' })
    for (const frame of frames.splice(0)) frame()
    expect(drawn).toEqual([])
    await run.finished
    for (const frame of frames.splice(0)) frame()
    expect(drawn).toEqual([true])
    engine.destroy()
  })
})
