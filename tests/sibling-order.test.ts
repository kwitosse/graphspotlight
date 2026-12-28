import { describe, expect, it } from 'vitest'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import {
  createDendrogramLayout,
  createRadialLayout,
  createTreeLayout,
  type GraphLayout,
  type SiblingOrder
} from '@graphspotlight/layouts'

/** One manager with a team, in the order in which the data lists it. */
function team(members: readonly (string | number)[]): RawGraph {
  return {
    nodes: ['boss', ...members].map((id) => ({ id })),
    edges: members.map((id) => ({
      id: `to ${id}`,
      source: 'boss',
      target: id,
      directed: true
    }))
  }
}

async function placesOf(layout: GraphLayout, graph: RawGraph) {
  const { positions } = await layout.run(createGraphStore(graph).snapshot())
  return positions.filter(({ id }) => id !== 'boss')
}

async function rowOf(layout: GraphLayout, graph: RawGraph) {
  const places = await placesOf(layout, graph)
  return places.sort((a, b) => a.position.x - b.position.x).map(({ id }) => id)
}

describe('the order of siblings', () => {
  it('follows the numbers in the IDs of a tree', async () => {
    const layout = createTreeLayout()
    expect(
      await rowOf(layout, team(['p10', 'p6', 'p9', 'p007', 'p7', 'p', 'a12']))
    ).toEqual(['a12', 'p', 'p6', 'p007', 'p7', 'p9', 'p10'])
    expect(await rowOf(layout, team([100, 20, 3]))).toEqual([3, 20, 100])
    expect(await rowOf(layout, team(['v1.10', 'v1.9', 'v1.9b']))).toEqual([
      'v1.9',
      'v1.9b',
      'v1.10'
    ])
  })

  it('can follow the data instead, also in stacks and between trees', async () => {
    const siblingOrder: SiblingOrder = 'data'
    const members = ['zoe', 'adam', 'mia']
    expect(
      await rowOf(createTreeLayout({ siblingOrder }), team(members))
    ).toEqual(members)
    const stack = await placesOf(
      createTreeLayout({ siblingOrder, leafPlacement: 'stacked' }),
      team(members)
    )
    expect(
      stack.sort((a, b) => a.position.y - b.position.y).map(({ id }) => id)
    ).toEqual(members)
    // One tree whose nodes have two roots.
    const roots = createGraphStore({
      nodes: [{ id: 'z' }, { id: 'a' }, { id: 'both' }],
      edges: [
        { id: 1, source: 'z', target: 'both', directed: true },
        { id: 2, source: 'a', target: 'both', directed: true }
      ]
    }).snapshot()
    const { positions } = createTreeLayout({
      siblingOrder,
      mode: 'spanning'
    }).run(roots)
    const xOf = (id: string) =>
      positions.find((node) => node.id === id)!.position.x
    expect(xOf('z')).toBeLessThan(xOf('a'))
  })

  it.each(['even', 'subtree'] as const)(
    'works on the rings of a radial layout with placement %s',
    async (placement) => {
      const members = ['p10', 'p2', 'p1', 'p11', 'p3']
      const around = async (siblingOrder?: SiblingOrder) => {
        const layout = createRadialLayout({
          rootId: 'boss',
          placement,
          startAngle: 0.1,
          ...(siblingOrder && { siblingOrder })
        })
        const { positions } = layout.run(
          createGraphStore(team(members)).snapshot()
        )
        const boss = positions.find(({ id }) => id === 'boss')!.position
        const turn = ({ x, y }: { x: number; y: number }) =>
          (Math.atan2(y - boss.y, x - boss.x) + 2 * Math.PI) % (2 * Math.PI)
        const ids = positions
          .filter(({ id }) => id !== 'boss')
          .sort((a, b) => turn(a.position) - turn(b.position))
          .map(({ id }) => String(id))
        // A ring has no first node, and may run either way.
        const start = ids.indexOf(siblingOrder ? 'p10' : 'p1')
        const ring = [...ids.slice(start), ...ids.slice(0, start)]
        return [ring, [ring[0], ...ring.slice(1).reverse()]]
      }
      expect(await around()).toContainEqual(['p1', 'p2', 'p3', 'p10', 'p11'])
      expect(await around('data')).toContainEqual(members)
    }
  )

  it('is the order of the data in a dendrogram', async () => {
    const members = ['p10', 'p6', 'p9']
    const places = await placesOf(createDendrogramLayout(), team(members))
    const spread = (axis: 'x' | 'y') =>
      new Set(places.map(({ position }) => position[axis])).size
    const axis = spread('x') > 1 ? 'x' : 'y'
    expect(
      places
        .sort((a, b) => a.position[axis] - b.position[axis])
        .map(({ id }) => id)
    ).toEqual(members)
  })

  it('accepts only the two orders', () => {
    const siblingOrder = 'name' as SiblingOrder
    expect(() => createTreeLayout({ siblingOrder })).toThrow('siblingOrder')
    expect(() => createRadialLayout({ siblingOrder })).toThrow('siblingOrder')
  })
})
