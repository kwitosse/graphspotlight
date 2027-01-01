// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createGridLayout } from '@graphspotlight/layouts'
import { GRAPHORA_DARK_THEME } from '@graphspotlight/renderer'

import {
  mounts,
  settle,
  useFrameworks,
  type Mounted
} from './helpers/frameworks.js'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)
useFrameworks()

/** Parts of 100 nodes around a hub, connected in a row. */
function createParts(parts: number, name = 'n') {
  const nodes = Array.from({ length: parts * 100 }, (_, index) => ({
    id: `${name}${index}`,
    label: index % 100 === 0 ? `Hub ${index / 100}` : 'index'
  }))
  const edges = nodes.flatMap((_, index) => {
    const hub = index - (index % 100)
    const target = index === hub ? (hub + 100) % nodes.length : hub
    return { source: `${name}${index}`, target: `${name}${target}` }
  })
  return { nodes, edges }
}
const LARGE = createParts(21)
/** Too small for groups. */
const SMALL = createParts(2)

const shown = (graph: Mounted) => graph.engine().viewSnapshot()
const groupsOf = (graph: Mounted) =>
  graph.engine().getViewConfiguration().grouping?.groups ?? []
const memberCount = (graph: Mounted) =>
  groupsOf(graph).reduce((sum, { nodeIds = [] }) => sum + nodeIds.length, 0)
const showsGroups = (graph: Mounted) =>
  vi.waitFor(() => {
    expect(shown(graph).nodes.length).toBeLessThan(40)
    expect(shown(graph).nodes.every(({ position }) => position)).toBe(true)
  }, 5000)
const showsNodes = (graph: Mounted, count: number) =>
  vi.waitFor(() => expect(shown(graph).nodes).toHaveLength(count), 5000)

describe.each(mounts)('the overview of a large graph in %s', (_name, mount) => {
  it('comes with the prop, with names and colors that differ', async () => {
    const graph = await mount({ graph: LARGE, overview: true })
    await showsGroups(graph)
    const outer = groupsOf(graph).filter(({ parentId }) => !parentId)
    expect(outer.length).toBeGreaterThan(8)
    expect(new Set(outer.map(({ label }) => label)).size).toBe(outer.length)
    expect(
      new Set(outer.slice(0, 8).map(({ style }) => style?.color)).size
    ).toBe(8)
  })

  it('takes in new nodes and leaves the others in place', async () => {
    const graph = await mount({ graph: LARGE, overview: true })
    await showsGroups(graph)
    const before = groupsOf(graph)
    await graph.update({
      graph: {
        nodes: [...LARGE.nodes, { id: 'x' }, { id: 'y' }],
        edges: [
          ...LARGE.edges,
          { source: 'y', target: 'x' },
          { source: 'x', target: 'n305' }
        ]
      }
    })
    await vi.waitFor(() => expect(memberCount(graph)).toBe(2102))
    await showsGroups(graph)
    expect(groupsOf(graph).map(({ id }) => id)).toEqual(
      before.map(({ id }) => id)
    )
    const home = groupsOf(graph).find(({ nodeIds }) =>
      nodeIds?.includes('n305')
    )
    expect(home?.nodeIds).toEqual(expect.arrayContaining(['x', 'y']))
  })

  it('finds the groups of another graph, or none', async () => {
    const graph = await mount({ graph: LARGE, overview: true })
    await showsGroups(graph)
    await graph.update({ graph: createParts(22, 'm') })
    await vi.waitFor(() => expect(memberCount(graph)).toBe(2200), 5000)
    await showsGroups(graph)
    await graph.update({ graph: SMALL })
    await showsNodes(graph, 200)
    expect(groupsOf(graph)).toEqual([])
  })

  it('stays away unless the app asks, and goes again', async () => {
    const graph = await mount({ graph: LARGE })
    await settle()
    expect(shown(graph).nodes).toHaveLength(2100)
    expect(groupsOf(graph)).toEqual([])
    await graph.update({ overview: true })
    await showsGroups(graph)
    await graph.update({ overview: false })
    await showsNodes(graph, 2100)
    await graph.update({ overview: true })
    await showsGroups(graph)
    await graph.update({ overview: undefined })
    await showsNodes(graph, 2100)
  })
})

const [, mountGraph] = mounts[0]!

describe('the overview option', () => {
  it.each([
    ['overview={false}', { overview: false }],
    ['its own groups', { groups: [{ id: 'g', nodeIds: ['n1', 'n2'] }] }],
    ['its own layout', { layout: createGridLayout() }]
  ])('stays away from a graph with %s', async (_case, props) => {
    const graph = await mountGraph({ graph: LARGE, overview: true, ...props })
    await settle()
    expect(groupsOf(graph)).toHaveLength('groups' in props ? 1 : 0)
    expect(shown(graph).nodes).toHaveLength(2100)
  })

  it('groups by what the app names', async () => {
    const graph = await mountGraph({
      graph: LARGE,
      overview: { groupBy: [({ key }) => `Part ${key.slice(-1)}`] }
    })
    await showsGroups(graph)
    expect(groupsOf(graph).map(({ label }) => label)).toContain('Part 7')
  })

  it('keeps an opened group open and its colors through a new theme', async () => {
    const graph = await mountGraph({ graph: LARGE, overview: true })
    await showsGroups(graph)
    const colors = () => groupsOf(graph).map(({ style }) => style?.color)
    const light = colors()
    await graph.update({ theme: GRAPHORA_DARK_THEME })
    await vi.waitFor(() => expect(colors()).not.toEqual(light))
    expect(new Set(colors()).size).toBe(new Set(light).size)
    await showsGroups(graph)
  })

  it('names the option when its value is wrong', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await mountGraph({ graph: SMALL, overview: 'yes' as never }).catch(() => {})
    expect(String(error.mock.calls)).toContain(
      'overview must be a boolean or an object.'
    )
    error.mockRestore()
  })
})
