import { createGraphStore, type Point } from '@graphspotlight/core'
import {
  createFamilyTreeLayout,
  isSameLayoutConfiguration,
  type FamilyTreeLayoutOptions,
  type LayoutGeometrySnapshot
} from '@graphspotlight/layouts'
import { describe, expect, it } from 'vitest'

interface Person {
  born?: number | string | Date
  parents?: string[]
  partners?: string[]
}
interface Relation {
  couple?: boolean
}
const card = { width: 100, height: 40 }

function arrange(
  people: Record<string, Person>,
  options: FamilyTreeLayoutOptions<Person, Relation> = {},
  sizeOf: (name: string) => { width: number; height: number } = () => card
) {
  const snapshot = createGraphStore<Person, Relation>({
    nodes: Object.entries(people).map(([id, data]) => ({ id, data })),
    edges: Object.entries(people).flatMap(
      ([id, { parents = [], partners = [] }]) => [
        ...parents.map((parent) => ({
          id: `${parent}>${id}`,
          source: parent,
          target: id,
          directed: true
        })),
        ...partners.map((partner) => ({
          id: `${id}+${partner}`,
          source: id,
          target: partner,
          directed: false
        }))
      ]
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
  const result = createFamilyTreeLayout<Person, Relation>({
    born: 'born',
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

/** The names of one row, from left to right. */
const row = (at: Record<string, Point>, names: string[]) => {
  expect(new Set(names.map((name) => at[name]!.y)).size).toBe(1)
  return [...names].sort((a, b) => at[a]!.x - at[b]!.x)
}

/** How often lines cross that do not belong to the same family. */
function countCrossings(lines: Record<string, readonly Point[]>) {
  const steps = Object.values(lines).flatMap((points) =>
    points.slice(1).map((end, index) => [points[index]!, end] as const)
  )
  const places = new Set<string>()
  for (const [a, b] of steps)
    for (const [c, d] of steps)
      if (
        a.y === b.y &&
        c.x === d.x &&
        Math.min(a.x, b.x) < c.x - 1 &&
        Math.max(a.x, b.x) > c.x + 1 &&
        Math.min(c.y, d.y) < a.y - 1 &&
        Math.max(c.y, d.y) > a.y + 1
      )
        places.add(`${Math.round(c.x)}:${Math.round(a.y)}`)
  return places.size
}

const twoFamilies: Record<string, Person> = {
  johan: { born: 1931 },
  astrid: { born: 1934, partners: ['johan'] },
  kwame: { born: 1936 },
  esi: { born: 1940, partners: ['kwame'] },
  karin: {
    born: 1955,
    parents: ['johan', 'astrid'],
    partners: ['samuel']
  },
  lars: { born: 1957, parents: ['johan', 'astrid'] },
  samuel: { born: 1968, parents: ['kwame', 'esi'] },
  grace: { born: 1965, parents: ['kwame', 'esi'] },
  elin: { born: 1989, parents: ['karin', 'samuel'] },
  nils: { born: 1986, parents: ['karin', 'samuel'] }
}

describe('family trees', () => {
  it('puts partners side by side and their children below the line', () => {
    const { at, lines } = arrange({
      mother: {},
      father: { partners: ['mother'] },
      older: { born: 1, parents: ['mother', 'father'] },
      younger: { born: 2, parents: ['mother', 'father'] }
    })
    expect(at.mother!.y).toBe(at.father!.y)
    expect(at.father!.x - at.mother!.x).toBe(124)
    const middle = (at.mother!.x + at.father!.x) / 2
    expect((at.older!.x + at.younger!.x) / 2).toBeCloseTo(middle)
    const bar = (at.mother!.y + at.older!.y) / 2
    // Both parents share the line down to the child.
    for (const parent of ['mother', 'father'])
      expect(lines[`${parent}>older`]).toEqual([
        at[parent],
        { x: middle, y: at[parent]!.y },
        { x: middle, y: bar },
        { x: at.older!.x, y: bar },
        at.older
      ])
  })

  it('sorts siblings by birth', () => {
    const people = (born: Person['born'][]) => ({
      parent: {},
      a: { born: born[0], parents: ['parent'] },
      b: { born: born[1], parents: ['parent'] },
      c: { born: born[2], parents: ['parent'] }
    })
    const names = ['a', 'b', 'c']
    const sorted = (...born: Person['born'][]) =>
      row(arrange(people(born)).at, names)
    expect(sorted(1990, 1985, 1987)).toEqual(['b', 'c', 'a'])
    expect(sorted('1990-05-01', '1985-01-01', '1985-01-02')).toEqual([
      'b',
      'c',
      'a'
    ])
    expect(
      sorted(new Date('2001-01-01'), new Date('2000-01-01'), undefined)
    ).toEqual(['b', 'a', 'c'])
    expect(
      row(arrange(people([3, 2, 1]), { born: undefined }).at, names)
    ).toEqual(names)
  })

  it('puts a couple between the families of both', () => {
    const { at, lines } = arrange(twoFamilies)
    expect(row(at, ['karin', 'lars', 'samuel', 'grace'])).toEqual([
      'grace',
      'samuel',
      'karin',
      'lars'
    ])
    expect(row(at, ['nils', 'elin'])).toEqual(['nils', 'elin'])
    expect(countCrossings(lines)).toBe(0)
  })

  it('gives every partnership of a person its own children', () => {
    const { at, lines } = arrange({
      root: {},
      hub: { parents: ['root'] },
      first: { partners: ['hub'] },
      second: { partners: ['hub'] },
      third: { partners: ['hub'] },
      a: { born: 1, parents: ['hub', 'first'] },
      b: { born: 2, parents: ['second', 'hub'] },
      c: { born: 3, parents: ['hub', 'third'] },
      d: { born: 4, parents: ['hub', 'third'] }
    })
    expect(row(at, ['hub', 'first', 'second', 'third'])).toEqual([
      'first',
      'hub',
      'second',
      'third'
    ])
    expect(row(at, ['a', 'b', 'c', 'd'])).toEqual(['a', 'b', 'c', 'd'])
    expect(countCrossings(lines)).toBe(0)
    // The line to the third partner goes above the second one.
    const line = lines['third+hub']!
    const top = Math.min(...line.map(({ y }) => y))
    expect(top).toBeLessThan(at.second!.y - 20)
    expect(top).toBeGreaterThan(at.root!.y + 20)
    // It comes down beside the third one, where the children start.
    const down = at.third!.x - 62
    expect(line).toContainEqual({ x: down, y: at.third!.y })
    for (const child of ['c', 'd'])
      for (const parent of ['hub', 'third'])
        expect(lines[`${parent}>${child}`]!.map(({ x }) => x)).toContain(down)
  })

  it('brings cousins and their families together', () => {
    const { at, lines } = arrange({
      grandpa: {},
      grandma: { partners: ['grandpa'] },
      anna: { born: 1, parents: ['grandpa', 'grandma'] },
      boris: { born: 2, parents: ['grandpa', 'grandma'] },
      eldest: { born: 20, parents: ['anna'], partners: ['cousin'] },
      other: { born: 21, parents: ['anna'] },
      brother: { born: 22, parents: ['boris'] },
      cousin: { born: 23, parents: ['boris'] },
      baby: { parents: ['eldest', 'cousin'] }
    })
    expect(at.eldest!.y).toBe(at.cousin!.y)
    expect(Math.abs(at.eldest!.x - at.cousin!.x)).toBe(124)
    expect(countCrossings(lines)).toBe(0)
  })

  it('leads a line past a generation when an uncle marries a niece', () => {
    const { at, lines } = arrange({
      top: {},
      father: { born: 1, parents: ['top'] },
      uncle: { born: 2, parents: ['top'], partners: ['niece'] },
      aunt: { born: 3, parents: ['top'] },
      niece: { born: 20, parents: ['father'] },
      nephew: { born: 21, parents: ['father'] },
      cousin: { born: 22, parents: ['aunt'] }
    })
    expect(at.uncle!.y).toBe(at.niece!.y)
    expect(at.uncle!.y).toBeGreaterThan(at.aunt!.y)
    expect(countCrossings(lines)).toBe(0)
  })

  it('puts the parents of a late partner right above them', () => {
    const { at } = arrange({
      a: {},
      b: { parents: ['a'] },
      c: { parents: ['b'] },
      partner: { partners: ['c'], parents: ['mother'] },
      mother: { parents: ['grandmother'] },
      grandmother: {}
    })
    expect(at.mother!.y).toBe(at.b!.y)
    expect(at.grandmother!.y).toBe(at.a!.y)
  })

  it('gives a child with two pairs of parents a line from each', () => {
    const { at, lines } = arrange({
      mother: {},
      father: { partners: ['mother'] },
      foster1: {},
      foster2: { partners: ['foster1'] },
      child: { parents: ['mother', 'foster1', 'father', 'foster2'] }
    })
    expect(Math.abs(at.mother!.x - at.father!.x)).toBe(124)
    expect(Math.abs(at.foster1!.x - at.foster2!.x)).toBe(124)
    for (const parent of ['mother', 'father', 'foster1', 'foster2'])
      expect(lines[`${parent}>child`]!.at(-1)).toEqual(at.child)
  })

  it('takes parents and partners from the data', () => {
    const snapshot = createGraphStore<Person, Relation>({
      nodes: [
        { id: 'child', data: { parents: ['a', 'b', 'nobody'] } },
        { id: 'a', data: {} },
        { id: 'b', data: {} },
        { id: 'c', data: {} }
      ],
      edges: [
        // This one leads from the child to the parent.
        { id: 'up', source: 'child', target: 'a' },
        { id: 'pair', source: 'a', target: 'c', data: { couple: true } }
      ]
    }).snapshot()
    const result = createFamilyTreeLayout<Person, Relation>({
      parentIds: 'parents',
      partner: 'couple'
    }).run(snapshot, { output: { edgeRoutes: 'required' } })
    const [child, a, b, c] = result.positions.map(({ position }) => position)
    expect(new Set([a!.y, b!.y, c!.y]).size).toBe(1)
    expect(child!.y).toBeGreaterThan(a!.y)
    const update = result.edgeRoutes!
    const points = update.mode === 'replace' && update.items[0]!.points
    expect(points && [points[0], points.at(-1)]).toEqual([child, a])
  })

  it('survives records that cannot be true', () => {
    const { at } = arrange({
      a: { parents: ['c'] },
      b: { parents: ['a'] },
      c: { parents: ['b'] },
      // The grandchild is also the partner.
      old: {},
      child: { parents: ['old'] },
      grandchild: { parents: ['child'], partners: ['old'] },
      last: { parents: ['old', 'grandchild'] },
      // Father and son with daughter and mother.
      father: { partners: ['daughter'] },
      son: { parents: ['father'], partners: ['mother'] },
      mother: {},
      daughter: { parents: ['mother'] }
    })
    expect(Object.values(at).every(({ x, y }) => Number.isFinite(x + y))).toBe(
      true
    )
    expect(at.child!.y).toBeGreaterThan(at.old!.y)
    expect(at.grandchild!.y).toBeGreaterThan(at.child!.y)
    expect(at.son!.y).toBeGreaterThan(at.father!.y)
  })

  it('turns into every direction', () => {
    const people = {
      parent: {},
      partner: { partners: ['parent'] },
      child: { parents: ['parent', 'partner'] }
    }
    const way = (direction: 'TB' | 'BT' | 'LR' | 'RL') => {
      const { at } = arrange(people, { direction })
      return [
        Math.sign(at.child!.x - (at.parent!.x + at.partner!.x) / 2),
        Math.sign(at.child!.y - (at.parent!.y + at.partner!.y) / 2)
      ]
    }
    expect(way('TB')).toEqual([0, 1])
    expect(way('BT')).toEqual([0, -1])
    expect(way('LR')).toEqual([1, 0])
    expect(way('RL')).toEqual([-1, 0])
  })

  it('puts families without a connection next to each other', () => {
    const { bounds } = arrange({
      ...twoFamilies,
      ...Object.fromEntries(
        Array.from({ length: 30 }, (_, index) => [`alone${index}`, {}])
      )
    })
    expect(bounds.width).toBeLessThan(1500)
    expect(bounds.height).toBeLessThan(1000)
  })

  it('keeps people and lines apart in random families', () => {
    let seed = 11
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let round = 0; round < 60; round++) {
      const count = 5 + Math.floor(random() * 30)
      const names = Array.from({ length: count }, (_, index) => `n${index}`)
      const people: Record<string, Person> = {}
      const some = (end: number) => names[Math.floor(random() * end)]!
      names.forEach((name, index) => {
        const older = () => (index > 2 ? [some(index)] : [])
        people[name] = {
          born: Math.floor(random() * 50),
          parents: [
            ...new Set([...older(), ...(random() < 0.7 ? older() : [])])
          ]
        }
      })
      for (const name of names)
        if (random() < 0.3) {
          const other = some(count)
          if (other !== name && !people[other]!.partners?.includes(name))
            people[name]!.partners = [other]
        }
      const sizes = new Map(
        names.map((name) => [
          name,
          { width: 40 + random() * 80, height: 20 + random() * 40 }
        ])
      )
      const { at, lines } = arrange(people, {}, (name) => sizes.get(name)!)
      const boxes = names.map((name) => {
        const { x, y } = at[name]!
        const { width, height } = sizes.get(name)!
        return {
          name,
          left: x - width / 2,
          right: x + width / 2,
          top: y - height / 2,
          bottom: y + height / 2
        }
      })
      const touches = (
        a: Omit<(typeof boxes)[number], 'name'>,
        b: Omit<(typeof boxes)[number], 'name'>
      ) =>
        a.left < b.right - 1e-6 &&
        b.left < a.right - 1e-6 &&
        a.top < b.bottom - 1e-6 &&
        b.top < a.bottom - 1e-6
      for (const a of boxes)
        for (const b of boxes)
          expect(a.name < b.name && touches(a, b)).toBe(false)
      for (const [id, points] of Object.entries(lines)) {
        // Only impossible couples keep a straight edge.
        if (points.length === 2) continue
        const ends = id.split(/[>+]/)
        for (let step = 1; step < points.length; step++) {
          const [from, to] = [points[step - 1]!, points[step]!]
          const line = {
            left: Math.min(from.x, to.x),
            right: Math.max(from.x, to.x),
            top: Math.min(from.y, to.y),
            bottom: Math.max(from.y, to.y)
          }
          for (const box of boxes)
            if (!ends.includes(box.name)) expect(touches(line, box)).toBe(false)
        }
      }
    }
  })

  it('checks its options and can be compared', () => {
    expect(() => createFamilyTreeLayout({ partnerGap: -1 })).toThrow(
      'partnerGap'
    )
    expect(() => createFamilyTreeLayout({ levelGap: NaN })).toThrow('levelGap')
    expect(() => createFamilyTreeLayout({ direction: 'up' as 'TB' })).toThrow(
      'direction'
    )
    expect(
      isSameLayoutConfiguration(
        createFamilyTreeLayout({ born: 'born' }),
        createFamilyTreeLayout({ born: 'born' })
      )
    ).toBe(true)
  })
})
