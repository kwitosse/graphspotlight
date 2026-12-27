import { createGraphStore, type Point } from '@graphspotlight/core'
import { createInitialLayout } from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

type Link = readonly [string, string]
type Places = ReadonlyMap<string, Point>

/** A long ladder, so that both ends are far away from each other. */
const ladder = (length: number): Link[] =>
  Array.from({ length }, (_, step): Link[] => [
    [`a${step}`, `b${step}`],
    [`a${step}`, `a${step + 1}`],
    [`b${step}`, `b${step + 1}`]
  ]).flat()

async function arrange(
  links: readonly Link[],
  previousPositions?: Places,
  changedNodeKeys?: readonly string[],
  alone: readonly string[] = []
): Promise<Places> {
  const snapshot = createGraphStore({
    nodes: [...new Set([...links.flat(), ...alone])].map((id) => ({ id })),
    edges: links.map(([source, target]) => ({
      id: `${source}-${target}`,
      source,
      target
    }))
  }).snapshot()
  const { positions } = await createInitialLayout({
    previousPositions,
    changedNodeKeys
  }).run(snapshot)
  return new Map(positions.map(({ key, position }) => [key, position]))
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const movedNodes = (before: Places, after: Places) =>
  [...before.keys()].filter(
    (key) => after.has(key) && distance(before.get(key)!, after.get(key)!) > 0
  )
const closestPair = (places: Places) => {
  const points = [...places.values()]
  return Math.min(
    ...points.flatMap((a, index) =>
      points.slice(index + 1).map((b) => distance(a, b))
    )
  )
}

describe('a small change to an arranged graph', () => {
  const links = ladder(60)

  it('adds a node and leaves everything far away in place', async () => {
    const before = await arrange(links)
    const after = await arrange([...links, ['a5', 'new']], before)
    const moved = movedNodes(before, after)
    expect(moved.length).toBeLessThan(before.size / 2)
    expect(moved).not.toContain('a55')
    expect(distance(after.get('new')!, after.get('a5')!)).toBeLessThan(200)
    expect(closestPair(after)).toBeGreaterThan(32)
  })

  it('removes a node and leaves everything far away in place', async () => {
    const before = await arrange(links)
    const after = await arrange(
      links.filter((link) => !link.includes('b5')),
      before
    )
    expect(after.has('b5')).toBe(false)
    expect(movedNodes(before, after)).not.toContain('a55')
  })

  it('brings two nodes closer when a new link joins them', async () => {
    const before = await arrange(links)
    const after = await arrange([...links, ['a5', 'a9']], before, ['a5', 'a9'])
    expect(distance(after.get('a5')!, after.get('a9')!)).toBeLessThan(
      distance(before.get('a5')!, before.get('a9')!)
    )
    expect(movedNodes(before, after)).not.toContain('a55')
  })

  it('arranges the graph again when most links lead elsewhere', async () => {
    const before = await arrange(links)
    const names = [...before.keys()]
    const swapped = new Map(
      names.map((name, index) => [name, names[(index * 37) % names.length]!])
    )
    const next = links.map(([a, b]): Link => [swapped.get(a)!, swapped.get(b)!])
    expect(await arrange(next, before, names)).toEqual(
      await arrange(next, before)
    )
  })

  it('puts a new part without a link to the others into free space', async () => {
    const before = await arrange(links)
    const after = await arrange(
      [...links, ['x', 'y'], ['y', 'z']],
      before,
      undefined,
      ['alone']
    )
    expect(closestPair(after)).toBeGreaterThan(32)
    expect(distance(after.get('x')!, after.get('y')!)).toBeLessThan(200)
  })

  it('gives the same result every time', async () => {
    const before = await arrange(links)
    const next: Link[] = [...links, ['a5', 'new'], ['new', 'more']]
    expect(await arrange(next, before)).toEqual(await arrange(next, before))
  })

  it('stays readable and calm over 100 changes', async () => {
    let current = links
    let before = await arrange(current)
    let moved = 0
    for (let step = 0; step < 100; step++) {
      const gone = current[(step * 37) % current.length]![1]
      const kept = current.filter((link) => !link.includes(gone))
      const near = kept[(step * 53) % kept.length]![0]
      current = [...kept, [near, `new${step}`]]
      const after = await arrange(current, before)
      moved += movedNodes(before, after).length / after.size / 100
      expect(closestPair(after)).toBeGreaterThan(32)
      before = after
    }
    expect(moved).toBeLessThan(0.6)
  })
})
