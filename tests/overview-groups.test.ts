import { describe, expect, it } from 'vitest'
import {
  createOverviewGroups,
  type OverviewGroup,
  type OverviewGroups,
  type OverviewGroupsOptions
} from '@graphspotlight/analytics'
import {
  createGraphStore,
  getSourceNodeSize,
  type GraphSnapshot
} from '@graphspotlight/core'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphViewGroup
} from '@graphspotlight/engine'

interface Page {
  topic?: string
  chapter?: string
}

/** Rings of 50 nodes with chords. Four rings each share many more edges. */
function createRings(rings: number, extra = 0): GraphSnapshot<Page> {
  const nodes = Array.from({ length: rings * 50 + extra }, (_, id) => ({
    id,
    label: `Page ${String(id)}`,
    data: {
      topic: `Topic ${String(Math.floor(id / 200))}`,
      chapter: `Chapter ${String(Math.floor(id / 50))}`
    }
  }))
  const edges: { source: number; target: number }[] = []
  for (let id = 0; id < rings * 50; id += 1) {
    const ring = id - (id % 50)
    for (const step of [1, 7, 11])
      edges.push({ source: id, target: ring + ((id + step) % 50) })
    const topic = id - (id % 200)
    if (id % 5 === 0)
      edges.push({ source: id, target: topic + ((id + 50) % 200) })
    if (id % 50 === 0)
      edges.push({ source: id, target: (id + 200) % (rings * 50) })
  }
  return createGraphStore<Page>({ nodes, edges }).snapshot()
}

const inside = ({ groups }: OverviewGroups, parentId?: string) =>
  groups.filter((group) => group.parentId === parentId)

function countNodes(result: OverviewGroups, group: OverviewGroup): number {
  return inside(result, group.id).reduce(
    (sum, inner) => sum + countNodes(result, inner),
    group.nodeIds.length
  )
}

/** What has to hold for every graph and every option. */
function check(
  graph: GraphSnapshot<Page>,
  options: OverviewGroupsOptions<Page> = {}
): OverviewGroups {
  const result = createOverviewGroups(graph, options)
  const { groups, defaultCollapsedGroupIds } = result
  expect(createOverviewGroups(graph, options)).toEqual(result)
  expect(defaultCollapsedGroupIds).toEqual(groups.map(({ id }) => id))
  expect(new Set(defaultCollapsedGroupIds).size).toBe(groups.length)
  const ids = groups.flatMap(({ nodeIds }) => nodeIds)
  expect(new Set(ids).size).toBe(ids.length)
  if (groups.length > 0) expect(ids).toHaveLength(graph.nodes.length)
  const known = new Set<string | undefined>([undefined])
  for (const { id, parentId, showAmount } of groups) {
    expect(known.has(parentId)).toBe(true)
    expect(showAmount).toBe(true)
    known.add(id)
  }
  for (const parent of known)
    expect(inside(result, parent).length).toBeLessThanOrEqual(
      options.maxGroups ?? 24
    )
  return result
}

describe('createOverviewGroups', () => {
  it('leaves a graph alone that is small enough to read', () => {
    expect(check(createRings(4))).toEqual({
      groups: [],
      defaultCollapsedGroupIds: []
    })
  })

  it('finds groups from the edges and groups inside large ones', () => {
    const graph = createRings(24)
    const result = check(graph, { maxGroups: 6, maxGroupSize: 60 })
    const outer = inside(result)
    expect(outer).toHaveLength(6)
    for (const group of outer) {
      expect(countNodes(result, group)).toBe(200)
      expect(inside(result, group.id)).toHaveLength(4)
      expect(group.label).toMatch(/^Around Page \d+$/)
    }
    // A group inside does not repeat the name of the one around it.
    for (const { parentId, label } of result.groups)
      expect(result.groups.find(({ id }) => id === parentId)?.label).not.toBe(
        label
      )
  })

  it('uses the names of the app and puts small groups together', () => {
    const graph = createRings(24)
    const groupBy: OverviewGroupsOptions<Page>['groupBy'] = [
      ({ data }) => data?.topic,
      ({ data }) => data?.chapter
    ]
    const named = check(graph, { groupBy, maxGroupSize: 100 })
    expect(inside(named).map(({ label }) => label)).toEqual(
      [0, 1, 2, 3, 4, 5].map((topic) => `Topic ${String(topic)}`)
    )
    expect(
      inside(named, inside(named)[1].id).map(({ label }) => label)
    ).toEqual(['Chapter 4', 'Chapter 5', 'Chapter 6', 'Chapter 7'])

    const few = check(graph, {
      groupBy: [({ data }) => data?.chapter],
      maxGroups: 4,
      labels: { other: 'Weitere' }
    })
    const [first, , , rest] = inside(few)
    expect(first.label).toBe('Chapter 0')
    expect(rest.label).toBe('Weitere')
    expect(countNodes(few, rest)).toBe(21 * 50)
    expect(inside(few, rest.id).map(({ label }) => label)).toEqual([
      'Chapter 3',
      'Chapter 4',
      'Chapter 5',
      'Weitere'
    ])
  })

  it('collects nodes without a name or an edge', () => {
    const graph = createRings(8, 30)
    const found = check(graph, {
      maxGroupSize: 250,
      labels: { around: ({ id }) => `Rund um ${String(id)}` }
    })
    expect(inside(found)[0].label).toMatch(/^Rund um \d+$/)
    expect(inside(found).at(-1)).toMatchObject({ label: 'Other' })
    expect(inside(found).at(-1)?.nodeIds).toHaveLength(30)
    const named = check(graph, {
      groupBy: [({ id, data }) => (Number(id) < 400 ? data?.topic : null)]
    })
    expect(inside(named).map(({ label }) => label)).toEqual([
      'Topic 0',
      'Topic 1',
      'Other'
    ])
  })

  it('ends when nothing can be divided', () => {
    const nodes = Array.from({ length: 5000 }, (_, id) => ({ id }))
    const build = (target: (id: number) => number | undefined) =>
      createGraphStore<Page>({
        nodes,
        edges: nodes.flatMap(({ id }) => {
          const other = target(id)
          return other === undefined ? [] : { source: id, target: other }
        })
      }).snapshot()
    expect(check(build(() => undefined)).groups).toEqual([])
    expect(check(build(() => 0)).groups).toEqual([])
    // A thousand separate rings of five.
    const rings = check(build((id) => id - (id % 5) + ((id + 1) % 5)))
    expect(rings.groups.length).toBeLessThan(100)
    // A chain, and the smallest number of groups per level.
    check(
      build((id) => (id + 1) % 5000),
      { maxGroups: 2, maxGroupSize: 1 }
    )
  })

  it('names the option that is wrong', () => {
    const graph = createRings(4)
    for (const [options, field] of [
      [{ maxGroups: 1 }, 'maxGroups'],
      [{ maxGroupSize: 0 }, 'maxGroupSize'],
      [{ groupBy: ['topic'] }, 'groupBy']
    ] as const)
      expect(() => createOverviewGroups(graph, options as never)).toThrow(field)
  })
})

describe('groups that show how much they hold', () => {
  const amount = (id: string, from: number, to: number): GraphViewGroup => ({
    id,
    nodeIds: Array.from({ length: to - from }, (_, index) => from + index),
    showAmount: true
  })
  const engine = createGraphEngine({
    graph: {
      nodes: Array.from({ length: 1000 }, (_, id) => ({
        id,
        position: { x: id, y: 0 }
      })),
      edges: [
        ...Array.from({ length: 64 }, (_, id) => ({ source: id, target: 900 })),
        { source: 1, target: 950 },
        { source: 950, target: 990 }
      ]
    }
  })
  const node = (id: string) =>
    engine.viewSnapshot().nodes.find(({ key }) => key === groupViewNodeId(id))!
  const width = (id: string) => getSourceNodeSize(node(id).attributes)?.width
  const style = (source: string, target: string) =>
    engine
      .viewSnapshot()
      .edges.find(
        (edge) =>
          edge.sourceKey === groupViewNodeId(source) &&
          edge.targetKey === groupViewNodeId(target)
      )?.attributes['graphora:style']

  it('sizes nodes and edges by what is inside and visible', () => {
    const groups = [
      amount('large', 0, 900),
      amount('middle', 900, 940),
      amount('small', 940, 960),
      { ...amount('plain', 960, 1000), showAmount: false }
    ]
    const collapsedGroupIds = groups.map(({ id }) => id)
    engine.setViewGroups({ groups, collapsedGroupIds })
    expect(width('large')).toBe(120)
    expect(width('small')).toBe(24)
    expect(width('plain')).toBeUndefined()
    expect(style('large', 'middle')).toEqual({ strokeWidth: 4, opacity: 0.6 })
    // A single edge must not look stronger than several.
    expect(style('large', 'small')).toEqual({
      strokeWidth: 1,
      opacity: 0.15 + 0.45 / 8
    })
    expect(style('small', 'plain')).toBeUndefined()

    engine.setViewFilters([
      {
        id: 'few',
        kind: 'node-filter',
        predicate: ({ id }) => Number(id) >= 675
      }
    ])
    expect(width('large')).toBe(60)
    engine.setViewFilters([])
    expect(width('large')).toBe(120)
  })

  it('follows a changed option and keeps sizes of the app', () => {
    const attributes = {
      'graphora:nodeSize': { width: 50, height: 30 },
      'graphora:style': { shape: 'hexagon' }
    }
    const show = (group: GraphViewGroup) =>
      engine.setViewGroups({ groups: [group], collapsedGroupIds: ['large'] })
    show({ ...amount('large', 0, 900), attributes })
    expect(width('large')).toBe(50)
    expect(node('large').attributes['graphora:style']).toMatchObject({
      shape: 'hexagon'
    })
    show(amount('large', 0, 900))
    expect(width('large')).toBe(120)
    show({ ...amount('large', 0, 900), showAmount: false })
    expect(width('large')).toBeUndefined()
  })
})
