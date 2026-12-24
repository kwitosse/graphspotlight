'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import type { GraphLayout } from '@graphspotlight/layouts'
import { Graph, GraphControls } from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import './family-tree.css'

export interface Person {
  id: string
  name: string
  born?: number
  died?: number
  /** Up to two. IDs that are not in the data are ignored. */
  parentIds?: readonly string[]
  /** One of the two partners is enough. */
  partnerId?: string
}

export interface FamilyTreeProps {
  /** Your data. Keep the array stable, for example with `useMemo`. */
  people: readonly Person[]
  theme?: 'light' | 'dark'
  onSelect?: (person: Person | undefined) => void
}

// Change the look here. On phones the generations run from left to right.
const WIDE = {
  card: { width: 168, height: 60 },
  gap: { partner: 28, person: 32, level: 72, lane: 14 }
}
const PHONE = {
  card: { width: 158, height: 54 },
  gap: { partner: 14, person: 20, level: 36, lane: 10 }
}
const FONT = 'system-ui, sans-serif'
const LOOK = {
  light: {
    card: '#ffffff',
    border: '#d5dceb',
    name: '#101932',
    years: '#52607a',
    line: '#aab5ca',
    path: '#324fe5',
    quiet: { card: '#f7f9fd', border: '#e1e6f0', text: '#69758c' },
    generations: ['#33789e', '#0f8573', '#b5620a', '#a03fa8', '#c23b52']
  },
  dark: {
    card: '#17223a',
    border: '#33425f',
    name: '#f1f5fb',
    years: '#b0bccf',
    line: '#56678a',
    path: '#9bb2ff',
    quiet: { card: '#101a2f', border: '#26334d', text: '#909eb6' },
    generations: ['#80c3e6', '#58cdb8', '#f0ac5c', '#dc93e2', '#ff93a3']
  }
}

export function FamilyTree({
  people,
  theme = 'light',
  onSelect
}: FamilyTreeProps) {
  const narrow = useNarrow()
  const [selected, setSelected] = useState<string>()
  const family = useMemo(() => readFamily(people), [people])
  const tree = useMemo(() => arrange(family, narrow), [family, narrow])
  const look = useMemo(() => createLook(theme, tree), [theme, tree])

  const ancestors = selected ? relatives(selected, family.parents) : none
  const descendants = selected ? relatives(selected, family.children) : none
  const lines = tree.lines.filter(
    ({ child, parents }) =>
      child === selected ||
      ancestors.has(child) ||
      parents.some((id) => id === selected || descendants.has(id))
  )
  const select = (id: string | undefined) => {
    setSelected(id)
    onSelect?.(family.byId.get(id ?? ''))
  }

  return (
    <div className="family-tree" data-theme={theme}>
      <Graph
        key={narrow ? 'phone' : 'wide'}
        className="family-tree-graph"
        ariaLabel="Family tree"
        graph={tree.graph}
        layout={tree.layout}
        // A phone starts with the two oldest generations at full size.
        defaultViewport={narrow ? tree.start : undefined}
        fitToViewOnLayout={narrow ? false : fit}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={look.styleRules}
        visuals={look.visuals}
        interactive={{ drag: false }}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds }) =>
          select(selectedNodeIds[0]?.toString())
        }
        highlight={{
          highlightedNodeIds: selected
            ? [selected, ...ancestors, ...descendants]
            : [],
          highlightedEdgeIds: lines.map(({ id }) => id)
        }}
      >
        <GraphControls position="bottom-right" showZoom={!narrow} />
      </Graph>
      <p className="family-tree-text" aria-live="polite">
        {selected && family.byId.has(selected)
          ? describe(selected, family, ancestors.size, descendants.size)
          : 'Select a person to see their ancestors and descendants.'}
      </p>
    </div>
  )
}

const none: ReadonlySet<string> = new Set()
const fit = { padding: 40, extent: 'rendered', maxZoom: 1 } as const

type Family = ReturnType<typeof readFamily>

/** Checks the records. Unknown IDs and impossible links are left out. */
function readFamily(people: readonly Person[]) {
  const byId = new Map(people.map((person) => [person.id, person]))
  const partner = new Map<string, string>()
  const parents = new Map<string, string[]>()
  const children = new Map<string, string[]>()
  const pair = (a: string, b: string) => {
    if (a === b || !byId.has(a) || !byId.has(b)) return
    if (partner.has(a) || partner.has(b)) return
    partner.set(a, b)
    partner.set(b, a)
  }
  for (const { id, partnerId } of people) if (partnerId) pair(id, partnerId)
  // Two parents stand together, also when no record says so.
  for (const { parentIds: [a, b] = [] } of people) if (a && b) pair(a, b)

  /** Whether the first person, or their partner, comes before the second. */
  const isAbove = (a: string, b: string, seen = new Set<string>()): boolean => {
    if (a === b || partner.get(a) === b) return true
    if (seen.has(a)) return false
    seen.add(a)
    return [a, partner.get(a) ?? a].some((id) =>
      children.get(id)?.some((child) => isAbove(child, b, seen))
    )
  }
  for (const { id, parentIds = [] } of byId.values())
    for (const parent of new Set(parentIds.slice(0, 2)))
      if (byId.has(parent) && !isAbove(id, parent)) {
        parents.set(id, [...(parents.get(id) ?? []), parent])
        children.set(parent, [...(children.get(parent) ?? []), id])
      }
  return { byId, partner, parents, children }
}

function relatives(id: string, links: ReadonlyMap<string, string[]>) {
  const found = new Set<string>()
  const visit = (id: string) => {
    for (const next of links.get(id) ?? [])
      if (!found.has(next)) {
        found.add(next)
        visit(next)
      }
  }
  visit(id)
  return found
}

/** One place in a row: a couple, a person, or nobody where a line passes. */
interface Place {
  people: string[]
  row: number
  size: number
  at: number
}
/** A point of a place where a line starts or ends. */
interface Port {
  place: Place
  id?: string
}
/** The shared line from one row to the next. */
interface Trunk {
  from: Port
  to: Port[]
  lane: number
}
/** The way from the parents to one child. */
interface Line {
  id: string
  parents: string[]
  child: string
  way: Trunk[]
}
type Point = { x: number; y: number }

/** Finds a position for everybody and the way of every line. */
function arrange(family: Family, sideways: boolean) {
  const { card, gap } = sideways ? PHONE : WIDE
  const { byId, partner, parents, children } = family
  const breadth = sideways ? card.height : card.width
  const depth = sideways ? card.width : card.height

  const placeOf = new Map<string, Place>()
  for (const id of byId.keys()) {
    if (placeOf.has(id)) continue
    const other = partner.get(id)
    const people = other === undefined ? [id] : [id, other]
    const size = people.length * (breadth + gap.partner) - gap.partner
    const place = { people, row: 0, size, at: 0 }
    for (const id of people) placeOf.set(id, place)
  }
  const places = [...new Set(placeOf.values())]
  const near = ({ people }: Place, links: ReadonlyMap<string, string[]>) =>
    people.flatMap((id) => links.get(id) ?? []).map((id) => placeOf.get(id)!)

  // Below the parents. Without parents, just above the children.
  for (let moved = true; moved;) {
    moved = false
    for (const place of places)
      for (const { row } of near(place, parents))
        if (row >= place.row) {
          place.row = row + 1
          moved = true
        }
  }
  for (const place of places) {
    const below = near(place, children).map(({ row }) => row)
    if (below.length > 0 && near(place, parents).length === 0)
      place.row = Math.min(...below) - 1
  }

  // Connected families next to each other.
  const rows: Place[][] = []
  const placed = new Set<Place>()
  const add = (place: Place) => {
    if (placed.has(place)) return
    placed.add(place)
    ;(rows[place.row] ??= []).push(place)
    near(place, children).forEach(add)
    near(place, parents).forEach(add)
  }
  places.filter(({ row }) => row === 0).forEach(add)

  const lines: Line[] = []
  const trunks: Trunk[][] = rows.map(() => [])
  const connect = (from: Port, group: Line[]) => {
    const row = from.place.row + 1
    const trunk: Trunk = { from, to: [], lane: 0 }
    trunks[row - 1]!.push(trunk)
    const later: Line[] = []
    for (const line of group) {
      line.way.push(trunk)
      const place = placeOf.get(line.child)!
      if (place.row === row) trunk.to.push({ place, id: line.child })
      else later.push(line)
    }
    if (later.length === 0) return
    // The line needs free space in a row that it passes.
    const free = { people: [], row, size: 0, at: 0 }
    rows[row]!.push(free)
    trunk.to.push({ place: free })
    connect({ place: free }, later)
  }
  for (const place of places) {
    const groups = new Map<string, Line[]>()
    for (const child of new Set(
      place.people.flatMap((id) => children.get(id) ?? [])
    )) {
      const couple = place.people.filter((id) =>
        parents.get(child)!.includes(id)
      )
      const key = couple.join('+')
      const line = { id: `${key}>${child}`, parents: couple, child, way: [] }
      groups.set(key, [...(groups.get(key) ?? []), line])
      lines.push(line)
    }
    for (const group of groups.values()) {
      const [id, other] = group[0]!.parents
      connect({ place, id: other ? undefined : id }, group)
    }
  }

  const offset = ({ place: { people }, id }: Port) =>
    id === undefined || people.length < 2
      ? 0
      : (people.indexOf(id) - 0.5) * (breadth + gap.partner)
  const at = (port: Port) => port.place.at + offset(port)
  untangle(rows, trunks, at)

  // Children to the middle of their parents, then parents to their children.
  const pull = (r: number, row: Place[] | undefined, toChildren: boolean) => {
    const wishes = new Map<Place, number[]>()
    const wish = (port: Port, value: number) => {
      const others = wishes.get(port.place) ?? []
      wishes.set(port.place, [...others, value - offset(port)])
    }
    for (const { from, to } of trunks[r]!) {
      const ends = to.map(at)
      if (toChildren) wish(from, (Math.min(...ends) + Math.max(...ends)) / 2)
      else for (const port of to) wish(port, at(from))
    }
    settle(row ?? [], wishes, gap.person)
  }
  for (let round = 0; round < 60; round++) {
    rows.forEach((_, r) => pull(r, rows[r + 1], false))
    for (let r = rows.length - 1; r >= 0; r--) pull(r, rows[r], true)
  }
  // An only child without children of its own goes straight below.
  for (const { from, to } of trunks.flat()) {
    const [port] = to
    if (to.length > 1 || near(port!.place, children).length > 0) continue
    const row = rows[port!.place.row]!
    settle(
      row,
      new Map([[port!.place, [at(from) - offset(port!)]]]),
      gap.person
    )
  }

  // Lines that would lie on each other get their own lanes.
  const starts = [0]
  trunks.forEach((list, r) => {
    const spans = list.map((trunk) => {
      const ends = [trunk.from, ...trunk.to].map(at)
      return { trunk, low: Math.min(...ends), high: Math.max(...ends) }
    })
    spans.sort((a, b) => a.low - b.low)
    spans.forEach(({ trunk, low }, i) => {
      const used = spans
        .slice(0, i)
        .filter(({ high }) => high + 12 > low)
        .map(({ trunk }) => trunk.lane)
      while (used.includes(trunk.lane)) trunk.lane++
    })
    const extra = Math.max(0, ...list.map(({ lane }) => lane)) * gap.lane
    starts.push(starts[r]! + depth + gap.level + extra)
  })

  const point = (along: number, across: number) =>
    sideways ? { x: across, y: along } : { x: along, y: across }
  const center = (id: string) => {
    const place = placeOf.get(id)!
    return point(at({ place, id }), starts[place.row]! + depth / 2)
  }
  /** The points of every line, and those from each parent to its start. */
  const ways = new Map<string, { points: Point[]; joins: [string, Point][] }>()
  for (const { id, parents, child, way } of lines) {
    const { from } = way[0]!
    const start = point(at(from), starts[from.place.row]! + depth / 2)
    const points = way.flatMap(({ from, lane }, i) => {
      const next = way[i + 1]?.from ?? { place: placeOf.get(child)!, id: child }
      const bar =
        starts[from.place.row]! + depth + gap.level / 2 + lane * gap.lane
      return [point(at(from), bar), point(at(next), bar)]
    })
    ways.set(id, {
      points: [start, ...points, center(child)],
      joins: parents.map((id) => [id, center(id)])
    })
  }
  const couples = places.filter(({ people }) => people.length === 2)
  for (const { people } of couples)
    ways.set(people.join('+'), { points: people.map(center), joins: [] })

  const layout: GraphLayout<Person> = {
    name: 'family-tree',
    run: ({ nodes }) => ({
      positions: nodes.map(({ id, key }) => ({
        id,
        key,
        position: center(String(id))
      })),
      bounds: null
    })
  }
  const top = rows[0]?.map(({ at }) => at) ?? [0]
  return {
    card,
    layout,
    lines,
    ways,
    rowOf: (id: string) => placeOf.get(id)!.row,
    start: {
      zoom: 1,
      // A bit further down, so that the button covers nobody.
      center: point((top[0]! + top.at(-1)!) / 2 + 40, depth + gap.level / 2)
    },
    graph: {
      nodes: [...byId.values()].map((person) => ({
        id: person.id,
        label: [person.name, years(person)].filter(Boolean).join(', '),
        data: person,
        attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: card }
      })),
      edges: [
        ...lines.map(({ id, parents: [source], child: target }) => ({
          id,
          source: source!,
          target
        })),
        ...couples.map(({ people: [source, target] }) => ({
          id: `${source}+${target}`,
          source: source!,
          target: target!
        }))
      ]
    }
  }
}

/** Swaps neighbors and partners as long as fewer lines cross. */
function untangle(
  rows: Place[][],
  trunks: Trunk[][],
  at: (port: Port) => number
) {
  const crossings = () => {
    for (const row of rows) settle(row, new Map(row.map((p) => [p, [0]])), 1)
    let count = 0
    for (const list of trunks) {
      const all = list.flatMap(({ from, to }) =>
        to.map((port) => [at(from), at(port)] as const)
      )
      for (const [a, b] of all)
        for (const [c, d] of all) if (a < c && b > d) count++
    }
    return count
  }
  let best = crossings()
  const attempt = (change: () => void) => {
    change()
    const count = crossings()
    if (count < best) best = count
    else change()
  }
  for (let before = Infinity; best > 0 && best < before;) {
    before = best
    for (const row of rows)
      row.forEach((place, i) => {
        attempt(() => place.people.reverse())
        if (i > 0) attempt(() => row.splice(i - 1, 2, row[i]!, row[i - 1]!))
      })
  }
  crossings()
}

/** Moves a row close to its wishes, in the same order and without overlap. */
function settle(row: Place[], wishes: Map<Place, number[]>, gap: number) {
  const goals = row.map((place) => {
    const wish = wishes.get(place)
    return wish ? wish.reduce((a, b) => a + b) / wish.length : place.at
  })
  const space = (i: number) => (row[i - 1]!.size + row[i]!.size) / 2 + gap
  const right = [...goals]
  for (let i = 1; i < row.length; i++)
    right[i] = Math.max(goals[i]!, right[i - 1]! + space(i))
  const left = [...goals]
  for (let i = row.length - 1; i > 0; i--)
    left[i - 1] = Math.min(goals[i - 1]!, left[i]! - space(i))
  // The middle between moving everybody right and moving everybody left.
  row.forEach((place, i) => (place.at = (left[i]! + right[i]!) / 2))
}

function createLook(
  mode: 'light' | 'dark',
  { card, ways, rowOf }: ReturnType<typeof arrange>
) {
  const colors = LOOK[mode]
  const { theme } = createAtlasTheme(mode)
  const left = -card.width / 2
  const top = -card.height / 2
  const radius = card.height * 0.31
  const avatar = left + radius + 10
  const text = avatar + radius + 8

  const person: CanvasNodeVisual<Person> = {
    bounds: () => ({ minX: left, minY: top, maxX: -left, maxY: -top }),
    // The origin is the center of the card.
    draw(context, { node, snapshot }) {
      const { name } = node.data!
      const lifespan = years(node.data!)
      const { highlightedNodeIds: lit = [] } = snapshot.interaction
      const quiet = lit.length > 0 && !lit.includes(node.id)
      const { generations } = colors
      context.fillStyle = quiet
        ? colors.quiet.text
        : generations[rowOf(String(node.id)) % generations.length]!
      context.globalAlpha *= 0.16
      context.beginPath()
      context.arc(avatar, 0, radius, 0, Math.PI * 2)
      context.fill()
      context.globalAlpha /= 0.16
      context.textBaseline = 'middle'
      context.textAlign = 'center'
      context.font = `650 13px ${FONT}`
      context.fillText(initials(name), avatar, 0.5)
      context.textAlign = 'left'
      context.fillStyle = quiet ? colors.quiet.text : colors.name
      context.font = `650 14px ${FONT}`
      const label = shorten(context, name, -left - text - 5)
      context.fillText(label, text, lifespan ? -9 : 0.5)
      context.fillStyle = quiet ? colors.quiet.text : colors.years
      context.font = `12px ${FONT}`
      context.fillText(lifespan, text, 10)
    },
    hitTest: () => true
  }

  /** The parts of a line in screen pixels. */
  const partsOf = ({
    edge: { id },
    snapshot: { viewport, interaction }
  }: CanvasEdgeVisualContext<Person>) => {
    const { highlightedNodeIds = [], highlightedEdgeIds = [] } = interaction
    const { points, joins } = ways.get(String(id)) ?? { points: [], joins: [] }
    const lit = highlightedEdgeIds.includes(id)
    const parts = [points]
    // Highlights the line between partners from the relative's side only.
    for (const [parent, from] of joins)
      if (lit && highlightedNodeIds.includes(parent))
        parts.push([from, points[0]!])
    const screen = ({ x, y }: Point) => ({
      x: (x - viewport.center.x) * viewport.zoom + viewport.width / 2,
      y: (y - viewport.center.y) * viewport.zoom + viewport.height / 2
    })
    return { lit, parts: parts.map((part) => part.map(screen)) }
  }
  const line: CanvasEdgeVisual<Person> = {
    // The whole view, because a line can be longer than its two ends.
    bounds: ({ snapshot: { viewport } }) => ({
      minX: 0,
      minY: 0,
      maxX: viewport.width,
      maxY: viewport.height
    }),
    draw(context, visual) {
      const { lit, parts } = partsOf(visual)
      // Keeps the shared part of a highlighted line on top of the others.
      if (!lit) context.globalCompositeOperation = 'destination-over'
      context.lineWidth = visual.edge.style.strokeWidth
      context.lineJoin = 'round'
      context.beginPath()
      for (const part of parts)
        part.forEach(({ x, y }, i) =>
          i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)
        )
      context.stroke()
    },
    // Lines only connect. They are not selected.
    hitTest: () => false
  }
  const node = {
    shape: 'rounded-rect' as const,
    fill: colors.card,
    stroke: colors.border,
    strokeWidth: 1
  }
  const edge = { stroke: colors.line, strokeWidth: 1.5 }
  const { quiet, path } = colors
  return {
    theme: { ...theme, backgroundColor: 'transparent' },
    styleRules: {
      nodes: [{ id: 'card', appearance: { node, label: { visible: false } } }],
      edges: [{ id: 'line', appearance: { edge } }]
    },
    interactionStyles: {
      hover: { node: { stroke: path } },
      focus: { node: { stroke: path, strokeWidth: 3 } },
      selection: { node: { stroke: path, strokeWidth: 2.5 } },
      highlight: {
        node: { stroke: path, strokeWidth: 1.5 },
        edge: { stroke: path, strokeWidth: 2 }
      },
      dimmed: {
        node: { opacity: 1, fill: quiet.card, stroke: quiet.border },
        edge: { opacity: 1 }
      }
    },
    visuals: { node: () => person, edge: () => line }
  }
}

/** Says in words who somebody is. */
function describe(id: string, family: Family, above: number, below: number) {
  const { byId, partner, parents, children } = family
  const person = byId.get(id)!
  const other = byId.get(partner.get(id) ?? '')
  const isCouple = person.partnerId === other?.id || other?.partnerId === id
  const from = parents.get(id)?.map((id) => byId.get(id)!.name)
  const facts = [
    years(person),
    from && `child of ${from.join(' and ')}`,
    other && isCouple && `partner of ${other.name}`,
    count(children.get(id)?.length ?? 0, 'child', 'children')
  ]
  return `${person.name}: ${facts.filter(Boolean).join(', ')}. Highlighted: ${count(above, 'ancestor')} and ${count(below, 'descendant')}.`
}

const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount || 'no'} ${amount === 1 ? one : many}`

function years({ born, died }: Person) {
  if (died === undefined) return born === undefined ? '' : `born ${born}`
  return born === undefined ? `died ${died}` : `${born} - ${died}`
}

const phone = '(max-width: 640px)'
function useNarrow() {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(phone)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => window.matchMedia(phone).matches,
    () => false
  )
}

const initials = (name: string) =>
  name
    .split(' ')
    .map((word) => word[0])
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('')

function shorten(context: CanvasRenderingContext2D, text: string, max: number) {
  if (context.measureText(text).width <= max) return text
  let end = text.length
  while (end > 0 && context.measureText(text.slice(0, end) + '…').width > max)
    end--
  return text.slice(0, end).trimEnd() + '…'
}
