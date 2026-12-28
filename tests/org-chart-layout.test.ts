import { createGraphStore } from '@graphspotlight/core'
import {
  createOrgChartLayout,
  isSameLayoutConfiguration,
  type LayoutGeometrySnapshot,
  type OrgChartLayoutOptions,
  type TeamPlacement
} from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

interface Person {
  manager?: string
  assistant?: boolean
  team?: TeamPlacement | 'auto'
}
const card = { width: 100, height: 40 }

/** People as `name: manager`, with cards of 100 by 40 unless told otherwise. */
function arrange(
  people: Record<string, Person>,
  options: OrgChartLayoutOptions<Person> = {},
  sizeOf: (name: string) => { width: number; height: number } = () => card
) {
  const snapshot = createGraphStore<Person>({
    nodes: Object.entries(people).map(([id, data]) => ({ id, data })),
    edges: Object.entries(people).flatMap(([id, { manager }]) =>
      manager ? [{ id, source: manager, target: id, directed: true }] : []
    )
  }).snapshot()
  const geometry: LayoutGeometrySnapshot = {
    units: 'world',
    provenance: {
      graphVersion: snapshot.version,
      styleRevision: 1,
      metricsRevision: 1
    },
    nodes: snapshot.nodes.map(({ id, key }) => ({
      id,
      key,
      size: sizeOf(String(id)),
      padding: { top: 0, right: 0, bottom: 0, left: 0 }
    })),
    labels: []
  }
  const result = createOrgChartLayout<Person>({
    assistant: 'assistant',
    placementOf: 'team',
    ...options
  }).run(snapshot, { geometry, output: { edgeRoutes: 'required' } })
  const at = Object.fromEntries(
    result.positions.map(({ id, position }) => [String(id), position])
  )
  const update = result.edgeRoutes!
  if (update.mode !== 'replace') throw new Error('Expected routes.')
  const lines = Object.fromEntries(
    snapshot.edges.map(({ id, source, target }) => [
      String(id),
      update.items.find((route) => route.id === id)?.points ?? [
        at[String(source)]!,
        at[String(target)]!
      ]
    ])
  )
  return { at, lines, bounds: result.bounds! }
}
const team = (manager: string, count: number, more: Person = {}) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, index) => [
      `${manager}${index + 1}`,
      { manager, ...more }
    ])
  )

describe('organization charts', () => {
  it('puts assistants beside the line, above the team', () => {
    const { at, lines } = arrange({
      boss: {},
      left: { manager: 'boss', assistant: true },
      right: { manager: 'boss', assistant: true },
      third: { manager: 'boss', assistant: true },
      ...team('boss', 3)
    })
    expect(at.left!.x).toBe(at.boss!.x - 66)
    expect(at.right!.x).toBe(at.boss!.x + 66)
    expect(at.left!.y).toBe(at.right!.y)
    expect(at.third!.y).toBeGreaterThan(at.left!.y)
    expect(at.boss1!.y - 20).toBeGreaterThan(at.third!.y + 20)
    // Down the line and then to the side.
    expect(lines.left).toEqual([
      at.boss,
      { x: at.boss!.x, y: at.left!.y },
      at.left
    ])
  })

  it('leaves room for an assistant without a team', () => {
    const { at, bounds } = arrange({
      top: {},
      a: { manager: 'top' },
      b: { manager: 'top' },
      helper: { manager: 'a', assistant: true },
      b1: { manager: 'b' }
    })
    expect(at.helper!.x + 50).toBeLessThan(at.a!.x)
    expect(bounds.maxY).toBeGreaterThanOrEqual(at.helper!.y + 20)
  })

  it('chooses a compact place for each team by itself', () => {
    const { at } = arrange({
      top: {},
      small: { manager: 'top' },
      large: { manager: 'top' },
      ...team('small', 5),
      ...team('large', 6)
    })
    expect(at.small!.y).toBe(at.large!.y)
    const column = (name: string, count: number) =>
      new Set(
        Array.from({ length: count }, (_, index) => at[name + (index + 1)]!.x)
      ).size
    expect(column('small', 5)).toBe(1)
    expect(column('large', 6)).toBe(2)
    // Read from left to right, with the line in the middle.
    expect(at.large1!.y).toBe(at.large2!.y)
    expect(at.large1!.x + at.large2!.x).toBeCloseTo(2 * at.large!.x)
  })

  it('draws each branch in its own way', () => {
    const { at } = arrange(
      {
        top: {},
        a: { manager: 'top', team: 'columns' },
        b: { manager: 'top', team: 'stacked' },
        c: { manager: 'top' },
        d: { manager: 'top', team: 'auto' },
        ...team('a', 2),
        ...team('b', 2),
        ...team('c', 2),
        ...team('d', 2)
      },
      { placement: 'row' }
    )
    expect(at.a1!.y).toBe(at.a2!.y)
    expect(at.a1!.x).toBeLessThan(at.a!.x)
    expect(at.b1!.x).toBe(at.b2!.x)
    expect(at.b1!.y).toBeLessThan(at.b2!.y)
    expect(at.c1!.y).toBe(at.c2!.y)
    expect(at.c1!.x + at.c2!.x).toBeCloseTo(2 * at.c!.x)
    expect(at.d1!.x).toBe(at.d2!.x)
  })

  it('has no tiny step in the line to someone almost below', () => {
    const { at, lines } = arrange(
      { top: {}, ...team('top', 3) },
      { placement: 'row' },
      (name) => ({ width: name === 'top1' ? 120 : 100, height: 40 })
    )
    expect(at.top2!.x).toBe(at.top!.x)
    expect(lines.top2).toEqual([at.top, at.top2])
  })

  it('needs far less width than one row', () => {
    const people = {
      top: {},
      ...team('top', 4),
      ...Object.assign({}, ...[1, 2, 3, 4].map((n) => team(`top${n}`, 8)))
    } as Record<string, Person>
    const auto = arrange(people).bounds
    const row = arrange(people, { placement: 'row' }).bounds
    expect(auto.width).toBeLessThan(row.width / 3)
  })

  it('follows the order of the data', () => {
    const { at } = arrange({
      top: {},
      z: { manager: 'top' },
      a: { manager: 'top' }
    })
    expect(at.z!.y).toBeLessThan(at.a!.y)
  })

  it.each(['TB', 'BT', 'LR', 'RL'] as const)(
    'keeps cards and lines apart: %s',
    (direction) => {
      let state = 7
      const next = () => (state = (state * 16807) % 2147483647) / 2147483647
      for (let round = 0; round < 60; round++) {
        const people: Record<string, Person> = { p0: {} }
        const count = 2 + Math.floor(next() * 45)
        for (let index = 1; index < count; index++) {
          const boss = Math.floor(next() * index * (0.3 + next() * 0.7))
          const way = Math.floor(next() * 6)
          people[`p${index}`] = {
            manager: `p${boss}`,
            assistant: next() < 0.2,
            team: (['row', 'stacked', 'columns'] as const)[way]
          }
        }
        const sizes = new Map(
          Object.keys(people).map((name) => [
            name,
            { width: 20 + next() * 120, height: 16 + next() * 60 }
          ])
        )
        const { at, lines } = arrange(
          people,
          { direction, nodeGap: 4 + next() * 20, levelGap: 10 + next() * 60 },
          (name) => sizes.get(name)!
        )
        const boxes = Object.keys(people).map((name) => ({
          name,
          left: at[name]!.x - sizes.get(name)!.width / 2,
          right: at[name]!.x + sizes.get(name)!.width / 2,
          top: at[name]!.y - sizes.get(name)!.height / 2,
          bottom: at[name]!.y + sizes.get(name)!.height / 2
        }))
        const meet = (
          box: (typeof boxes)[number],
          other: Omit<(typeof boxes)[number], 'name'>
        ) =>
          Math.min(box.right, other.right) - Math.max(box.left, other.left) >
            -1e-6 &&
          Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) >
            -1e-6
        const found: string[] = []
        boxes.forEach((box, index) => {
          for (const other of boxes.slice(0, index))
            if (meet(box, other)) found.push(`${box.name} on ${other.name}`)
        })
        for (const [name, points] of Object.entries(lines))
          for (let index = 1; index < points.length; index++) {
            const [a, b] = [points[index - 1]!, points[index]!]
            // Right angles only.
            expect(
              Math.min(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
            ).toBeLessThan(1e-6)
            for (const box of boxes)
              if (
                box.name !== name &&
                box.name !== people[name]!.manager &&
                meet(box, {
                  left: Math.min(a.x, b.x),
                  right: Math.max(a.x, b.x),
                  top: Math.min(a.y, b.y),
                  bottom: Math.max(a.y, b.y)
                })
              )
                found.push(`line to ${name} behind ${box.name}`)
          }
        expect(found).toEqual([])
      }
    }
  )

  it('arranges 10,000 people, also in one long chain', () => {
    const people: Record<string, Person> = { p0: {} }
    for (let index = 1; index < 10_000; index++)
      people[`p${index}`] = {
        manager: `p${index < 5_000 ? index - 1 : index % 5_000}`
      }
    const { at } = arrange(people)
    expect(Object.keys(at)).toHaveLength(10_000)
  })

  it('can be compared when options are names, and explains mistakes', () => {
    const create = (options: OrgChartLayoutOptions<Person> = {}) =>
      createOrgChartLayout<Person>({ assistant: 'assistant', ...options })
    expect(isSameLayoutConfiguration(create(), create())).toBe(true)
    expect(
      isSameLayoutConfiguration(create(), create({ placement: 'columns' }))
    ).toBe(false)
    expect(() => create({ placement: 'grid' as 'row' })).toThrow('placement')
    expect(() => create({ indent: -1 })).toThrow('indent')
    expect(() => create({ levelGap: NaN })).toThrow('levelGap')
    expect(() =>
      arrange({ a: {}, b: { manager: 'a', assistant: 'yes' as never } })
    ).toThrow('assistant of node b must be true or false: yes')
    expect(() => arrange({ a: { team: 'grid' as 'row' } })).toThrow(
      'placement of node a'
    )
  })
})
