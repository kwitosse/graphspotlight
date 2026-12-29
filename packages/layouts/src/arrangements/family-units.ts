import type { GraphId } from '@graphspotlight/core'

import {
  compareValues,
  readField,
  type Draft,
  type EdgeField,
  type Link,
  type NodeField
} from './arrange.js'

/** Two people whose children hang on the line between them. */
interface Couple {
  readonly people: readonly [number, number]
  /** The edges between them. Empty when only a child connects them. */
  readonly links: Link<unknown>[]
}

/** People in one row next to each other: partners, and partners of partners. */
export interface Unit {
  members: number[]
  /** The person with the most partners. The others stand around them. */
  readonly hub: number
  readonly couples: Couple[]
  /** Families in which somebody of this unit is a parent. */
  readonly below: Family[]
  /** Families in which somebody of this unit is a child. */
  readonly above: { readonly family: Family; readonly person: number }[]
}

/** The children of one couple, or of one parent. */
export interface Family {
  readonly unit: Unit
  readonly parents: readonly number[]
  /** In order of birth. */
  readonly children: number[]
}

export interface ParentLink {
  readonly link: Link<unknown>
  readonly family: Family
  readonly parent: number
  readonly child: number
}

export interface FamilyFields<N, E> {
  readonly parentIds?: NodeField<
    N,
    GraphId | readonly GraphId[] | null | undefined
  >
  readonly partner?: EdgeField<E, unknown>
  readonly born?: NodeField<N, Date | string | number | null | undefined>
}

/** Finds out who belongs together. Impossible links are left out. */
export function readUnits<N, E>(
  draft: Draft<N, E>,
  { parentIds, partner, born }: FamilyFields<N, E>
) {
  const { nodes, links } = draft
  const count = nodes.length
  const isPartner = ({ edge }: Link<E>): boolean =>
    partner === undefined
      ? !edge.directed
      : Boolean(
          typeof partner === 'function'
            ? partner(edge)
            : (edge.data as Record<string, unknown> | undefined)?.[partner]
        )
  const keyOf = (a: number, b: number) =>
    a < b ? a * count + b : b * count + a

  const couples = new Map<number, Couple>()
  const pair = (a: number, b: number): Couple => {
    const known = couples.get(keyOf(a, b))
    if (known) return known
    const couple: Couple = { people: [a, b], links: [] }
    couples.set(keyOf(a, b), couple)
    return couple
  }
  const parents = nodes.map((): number[] => [])
  const relate = (parent: number, child: number) => {
    if (parent !== child && !parents[child]!.includes(parent))
      parents[child]!.push(parent)
  }
  const others: Link<E>[] = []
  for (const link of links)
    if (isPartner(link)) pair(link.source, link.target).links.push(link)
    else others.push(link)
  if (parentIds === undefined)
    for (const { source, target } of others) relate(source, target)
  else
    readField(nodes, parentIds).forEach((ids, child) => {
      for (const id of Array.isArray(ids) ? (ids as GraphId[]) : [ids]) {
        const parent = id == null ? -1 : draft.indexOf(id)
        if (parent >= 0) relate(parent, child)
      }
    })
  withoutCycles(parents)

  // A child of two people makes them a couple, unless they have others.
  const parentGroups = parents.map((all) => {
    const rest = [...all]
    const groups: number[][] = []
    const take = (isPair: (a: number, b: number) => boolean) => {
      for (let i = 0; i < rest.length; i++) {
        const j = rest.findIndex((b, at) => at > i && isPair(rest[i]!, b))
        if (j < 0) continue
        groups.push([rest[i]!, rest[j]!])
        rest.splice(j, 1)
        rest.splice(i--, 1)
      }
    }
    take((a, b) => couples.has(keyOf(a, b)))
    take((a, b) => pair(a, b) !== undefined)
    return [...groups, ...rest.map((one) => [one])]
  })

  const { find, joined } = joinCouples(parents, [...couples.values()])
  const unitOf: Unit[] = []
  const units: Unit[] = []
  const partners = nodes.map((): number[] => [])
  for (const { people } of joined) {
    partners[people[0]]!.push(people[1])
    partners[people[1]]!.push(people[0])
  }
  const members = new Map<number, number[]>()
  for (let person = 0; person < count; person++) {
    const all = members.get(find(person))
    if (all) all.push(person)
    else members.set(find(person), [person])
  }
  for (const all of members.values()) {
    const hub = all.reduce((best, person) =>
      partners[person]!.length > partners[best]!.length ? person : best
    )
    const unit = {
      hub,
      members: lineUp(hub, partners),
      couples: [],
      below: [],
      above: []
    }
    units.push(unit)
    for (const person of all) unitOf[person] = unit
  }
  for (const couple of joined) unitOf[couple.people[0]]!.couples.push(couple)

  // Everybody in order of birth, so that each family is in that order, too.
  const order = nodes.map((_, person) => person)
  if (born !== undefined) {
    const time = readField(nodes, born).map((value) =>
      value instanceof Date ? value.getTime() : value
    )
    order.sort((a, b) => compareValues(time[a], time[b]) || a - b)
  }
  const families = new Map<string, Family>()
  const familyOf = new Map<number, Family>()
  for (const child of order)
    for (const group of parentGroups[child]!) {
      // Partners that cannot stand together have a line each.
      const together =
        group.length === 2 && unitOf[group[0]!] === unitOf[group[1]!]
      for (const own of together || group.length === 1
        ? [group]
        : group.map((one) => [one])) {
        const key = [...own].sort((a, b) => a - b).join('+')
        let family = families.get(key)
        if (!family) {
          family = { unit: unitOf[own[0]!]!, parents: own, children: [] }
          families.set(key, family)
          family.unit.below.push(family)
        }
        family.children.push(child)
        unitOf[child]!.above.push({ family, person: child })
        for (const parent of own) familyOf.set(parent * count + child, family)
      }
    }

  const parentLinks: ParentLink[] = []
  for (const link of others) {
    const { source, target } = link
    const down = familyOf.get(source * count + target)
    const up =
      parentIds === undefined
        ? undefined
        : familyOf.get(target * count + source)
    const family = down ?? up
    if (!family) continue
    const [parent, child] = down ? [source, target] : [target, source]
    parentLinks.push({ link, family, parent, child })
  }
  return { units, unitOf, parentLinks }
}

/** Drops links that would make somebody their own ancestor. */
function withoutCycles(parents: number[][]): void {
  // 0 is new, 1 is on the current way, 2 is done.
  const state = new Uint8Array(parents.length)
  const cursor = new Uint32Array(parents.length)
  parents.forEach((_, start) => {
    if (state[start] !== 0) return
    const way = [start]
    state[start] = 1
    while (way.length > 0) {
      const person = way[way.length - 1]!
      const next = parents[person]![cursor[person]!]
      if (next === undefined) {
        state[person] = 2
        way.pop()
      } else if (state[next] === 1) parents[person]!.splice(cursor[person]!, 1)
      else {
        cursor[person]!++
        if (state[next] === 0) {
          state[next] = 1
          way.push(next)
        }
      }
    }
  })
}

/**
 * Puts couples into the same row, except where one of them would then be above
 * themselves, such as a partner who is also a grandchild.
 */
function joinCouples(
  parents: readonly (readonly number[])[],
  couples: readonly Couple[]
) {
  const count = parents.length
  let root = parents.map((_, person) => person)
  const find = (person: number): number => {
    while (root[person] !== person) person = root[person] = root[root[person]!]!
    return person
  }
  for (const { people } of couples) root[find(people[0])] = find(people[1])

  const waiting = new Uint32Array(count)
  for (const all of parents) for (const parent of all) waiting[find(parent)]!++
  const groups = () => {
    const members = parents.map((): number[] => [])
    parents.forEach((_, person) => members[find(person)]!.push(person))
    return members
  }
  const members = groups()
  const free = members.flatMap((all, group) =>
    all.length > 0 && waiting[group] === 0 ? [group] : []
  )
  for (const group of free)
    for (const person of members[group]!)
      for (const parent of parents[person]!)
        if (--waiting[find(parent)]! === 0) free.push(find(parent))
  if (free.length === members.filter((all) => all.length > 0).length)
    return { find, joined: couples }

  // Somewhere is a cycle. Now every couple has to be checked.
  root = parents.map((_, person) => person)
  const together = groups()
  const isBelow = (person: number, other: number): boolean => {
    const goal = find(other)
    const reached = new Set([find(person)])
    for (const group of reached)
      for (const member of together[group]!)
        for (const parent of parents[member]!) {
          if (find(parent) === goal) return true
          reached.add(find(parent))
        }
    return false
  }
  const joined = couples.filter(({ people: [a, b] }) => {
    const [from, to] = [find(a), find(b)]
    if (from === to) return true
    if (isBelow(a, b) || isBelow(b, a)) return false
    root[from] = to
    together[to]!.push(...together[from]!)
    return true
  })
  return { find, joined }
}

/**
 * The first partner on the left and the others on the right, in the order of
 * the data. Partners of partners follow on the outside.
 */
function lineUp(hub: number, partners: readonly (readonly number[])[]) {
  const seen = new Set([hub])
  const chain = (start: number): number[] => {
    const found: number[] = []
    const next = [start]
    while (next.length > 0) {
      const person = next.pop()!
      if (seen.has(person)) continue
      seen.add(person)
      found.push(person)
      next.push(...[...partners[person]!].reverse())
    }
    return found
  }
  const [first, ...rest] = partners[hub]!
  if (first === undefined) return [hub]
  if (rest.length === 0) return [hub, ...chain(first)]
  return [...chain(first).reverse(), hub, ...rest.flatMap(chain)]
}
