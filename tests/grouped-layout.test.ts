import { describe, expect, it } from 'vitest'
import { createGraphEngine, type GraphViewGroup } from '@graphspotlight/engine'
import {
  createBalloonLayout,
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createGroupedLayout,
  createRadialLayout,
  createStressLayout,
  createTreeLayout,
  isSameLayoutConfiguration,
  type GraphLayout
} from '@graphspotlight/layouts'

const layouts: Record<string, () => GraphLayout> = {
  balloon: () => createBalloonLayout(),
  circular: () => createCircularLayout(),
  force: () => createForceLayout({ iterations: 60 }),
  grid: () => createGridLayout(),
  radial: () => createRadialLayout(),
  stress: () => createStressLayout(),
  // Seen from outside, groups that share edges are no tree any more.
  tree: () => createTreeLayout({ mode: 'spanning' })
}

const nodes = Array.from({ length: 18 }, (_, index) => ({
  id: `n${index}`,
  ...(index % 3 === 0 && {
    attributes: { 'graphora:nodeSize': { width: 140, height: 50 } }
  })
}))
const edges = Array.from({ length: 17 }, (_, index) => ({
  id: `e${index}`,
  source: `n${Math.floor(index / 2)}`,
  target: `n${index + 1}`,
  directed: true
}))
const members = (from: number, to: number) =>
  nodes.slice(from, to).map(({ id }) => id)
// The groups cut across the tree, so a plain layout mixes them.
const groups: readonly GraphViewGroup[] = [
  { id: 'outer', nodeIds: members(0, 3) },
  { id: 'inner', parentId: 'outer', nodeIds: members(3, 8) },
  { id: 'other', nodeIds: members(8, 14) }
]

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}
const overlap = (a: Box, b: Box) =>
  a.left < b.right - 0.01 &&
  b.left < a.right - 0.01 &&
  a.top < b.bottom - 0.01 &&
  b.top < a.bottom - 0.01

async function arrange(
  layout: GraphLayout,
  collapsedGroupIds: readonly string[] = []
) {
  const engine = createGraphEngine({ graph: { nodes, edges }, layout })
  engine.setViewGroups({ groups, collapsedGroupIds })
  await engine.runLayout()
  const places = new Map(
    engine.viewSnapshot().nodes.map(({ key, position }) => [key, position!])
  )
  const boxes = new Map(
    engine.createLayoutGeometry().nodes.map(({ key, size }) => {
      const { x, y } = places.get(key)!
      return [
        key,
        {
          left: x - size.width / 2,
          right: x + size.width / 2,
          top: y - size.height / 2,
          bottom: y + size.height / 2
        }
      ]
    })
  )
  const around = (id: string, padding: number): Box => {
    const group = engine.viewSnapshot().groups!.find((item) => item.id === id)!
    const inside = group.visibleNodeKeys.map((key) => boxes.get(key)!)
    return {
      left: Math.min(...inside.map(({ left }) => left)) - padding,
      right: Math.max(...inside.map(({ right }) => right)) + padding,
      top: Math.min(...inside.map(({ top }) => top)) - padding,
      bottom: Math.max(...inside.map(({ bottom }) => bottom)) + padding
    }
  }
  return { engine, boxes, around }
}

describe('grouped layout', () => {
  it.each(Object.keys(layouts))(
    'keeps every open group in a box of its own with the %s layout',
    async (name) => {
      const { engine, boxes, around } = await arrange(
        createGroupedLayout({ layout: layouts[name]!() })
      )
      const drawn = {
        outer: around('outer', 52),
        inner: around('inner', 28),
        other: around('other', 28)
      }
      expect(overlap(drawn.outer, drawn.other)).toBe(false)
      for (const { id, visibleNodeKeys } of engine.viewSnapshot().groups!)
        for (const [key, box] of boxes)
          if (!visibleNodeKeys.includes(key))
            expect(
              overlap(box, drawn[id as keyof typeof drawn]),
              `${key} in ${id}`
            ).toBe(false)
      const all = [...boxes.values()]
      if (name !== 'force')
        all.forEach((box, index) =>
          all
            .slice(index + 1)
            .forEach((other) => expect(overlap(box, other)).toBe(false))
        )
      engine.destroy()
    }
  )

  it('arranges the inside of groups with a layout of its own', async () => {
    const { engine, boxes } = await arrange(
      createGroupedLayout({
        layout: createTreeLayout({ mode: 'spanning' }),
        inside: createGridLayout({ columns: 1 })
      })
    )
    const middle = (key: string) => {
      const { left, right } = boxes.get(key)!
      return (left + right) / 2
    }
    for (const key of members(9, 14))
      expect(middle(key)).toBeCloseTo(middle('n8'))
    engine.destroy()
  })

  it('returns the same arrangement as the layout itself without open groups', async () => {
    const plain = await arrange(createTreeLayout(), ['outer', 'other'])
    const grouped = await arrange(
      createGroupedLayout({ layout: createTreeLayout() }),
      ['outer', 'other']
    )
    expect([...grouped.boxes]).toEqual([...plain.boxes])
    plain.engine.destroy()
    grouped.engine.destroy()
  })

  it('compares its configuration by the layouts in it', () => {
    const make = (columns: number) =>
      createGroupedLayout({
        layout: createTreeLayout(),
        inside: createGridLayout({ columns })
      })
    expect(isSameLayoutConfiguration(make(2), make(2))).toBe(true)
    expect(isSameLayoutConfiguration(make(2), make(3))).toBe(false)
  })

  it('stops when the run is cancelled', async () => {
    const engine = createGraphEngine({
      graph: { nodes, edges },
      layout: createGroupedLayout({ layout: createStressLayout() })
    })
    engine.setViewGroups({ groups })
    const run = engine.runLayout()
    engine.cancelPositionWork()
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
    expect(engine.snapshot().nodes.every(({ position }) => !position)).toBe(
      true
    )
    engine.destroy()
  })
})
