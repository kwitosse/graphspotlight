'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import { Graph, GraphControls } from '@graphspotlight/react'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  worldToScreen,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import './company-ownership.css'

export interface Owner {
  id: string
  name: string
  kind: 'person' | 'company'
  country?: string
}

export interface Share {
  ownerId: string
  companyId: string
  /** From 0 to 100. */
  percent: number
}

export interface CompanyOwnershipProps {
  /** Your data. Keep both arrays stable, for example with `useMemo`. */
  owners: readonly Owner[]
  shares: readonly Share[]
  /** The company to look at first. Default: the one that owns nothing. */
  companyId?: string
  /** People with more than this share in percent are marked. */
  threshold?: number
  theme?: 'light' | 'dark'
  onSelect?: (owner: Owner | undefined) => void
}

// Change the look here. All text keeps at least 12 px at zoom 1.
const SIZES = {
  wide: {
    card: { width: 188, height: 60 },
    /** Cards next to each other before a second row starts. */
    columns: 5,
    gap: 26,
    /** The room for a long line that passes a row of cards. */
    lane: 20,
    /** Room for one percentage, and the heights between two rows. */
    percent: { width: 48, height: 18 },
    start: 12,
    track: 12,
    arrow: 14
  },
  phone: {
    card: { width: 108, height: 40 },
    columns: 3,
    gap: 10,
    lane: 12,
    percent: { width: 42, height: 17 },
    start: 8,
    track: 9,
    arrow: 12
  }
}
const FONT = 'system-ui, sans-serif'
const LOOK = {
  light: {
    card: '#ffffff',
    border: '#d5dceb',
    name: '#101932',
    detail: '#52607a',
    line: '#aab5ca',
    path: '#324fe5',
    person: '#0f8573',
    company: '#4a5fd9'
  },
  dark: {
    card: '#17223a',
    border: '#33425f',
    name: '#f1f5fb',
    detail: '#b0bccf',
    line: '#56678a',
    path: '#9bb2ff',
    person: '#58cdb8',
    company: '#93a5ff'
  }
}

export function CompanyOwnership({
  owners,
  shares,
  companyId,
  threshold = 25,
  theme = 'light',
  onSelect
}: CompanyOwnershipProps) {
  const narrow = useNarrow()
  const [ownCompany, setCompany] = useState<string>()
  const [selected, setSelected] = useState<string>()

  const data = useMemo(() => clean(owners, shares), [owners, shares])
  const graph = useMemo(
    () => toGraph(data, narrow ? SIZES.phone : SIZES.wide),
    [data, narrow]
  )
  const companies = owners.filter(({ kind }) => kind === 'company')
  const company =
    data.byId.get(ownCompany ?? companyId ?? '') ??
    companies.find(({ id }) => data.shares.every((s) => s.ownerId !== id)) ??
    companies[0]
  const control = useMemo(
    () => findControl(data, company?.id ?? ''),
    [data, company]
  )
  const look = useMemo(
    () => createLook(theme, narrow, control),
    [theme, narrow, control]
  )

  const person = data.byId.get(selected ?? '')
  const paths = control.people.find(({ id }) => id === selected)?.paths ?? []
  const onPath = paths.flat()

  const select = (id: string | undefined) => {
    const owner = data.byId.get(id ?? '')
    if (owner?.kind === 'company') setCompany(owner.id)
    setSelected(owner?.kind === 'person' ? owner.id : undefined)
    onSelect?.(owner)
  }

  return (
    <div className="company-ownership" data-theme={theme}>
      <div className="company-ownership-main">
        <Graph
          className="company-ownership-graph"
          ariaLabel="Company ownership"
          graph={graph}
          layout={givenPlaces}
          fitToViewOnLayout={narrow ? fitPhone : fit}
          theme={look.theme}
          interactionStyles={look.interactionStyles}
          styleRules={look.styleRules}
          visuals={look.visuals}
          interactive={{ drag: false }}
          selection={{
            selectedNodeIds: [person?.id ?? company?.id ?? ''].filter(Boolean)
          }}
          onSelectionChange={({ selectedNodeIds }) =>
            select(selectedNodeIds[0]?.toString())
          }
          highlight={{
            highlightedNodeIds: [
              ...new Set(onPath.flatMap((s) => [s.ownerId, s.companyId]))
            ],
            highlightedEdgeIds: [...new Set(onPath.map(({ id }) => id))]
          }}
        >
          {!narrow && <GraphControls position="bottom-right" />}
        </Graph>
        <section className="company-ownership-panel">
          <label>
            People in control of
            <select
              value={company?.id}
              onChange={(event) => select(event.target.value)}
            >
              {companies.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <ul>
            {control.people.map(({ id, total }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={id === selected}
                  onClick={() => select(id === selected ? undefined : id)}
                >
                  <span>{data.byId.get(id)?.name}</span>
                  <b>{percent(total)}</b>
                  {total > threshold && <small>Beneficial owner</small>}
                </button>
              </li>
            ))}
          </ul>
          <p>
            <span>
              {control.people.length > 0
                ? 'Other shareholders'
                : 'No person found'}
            </span>
            <b>{percent(control.rest)}</b>
          </p>
          <p className="company-ownership-note">
            Beneficial owner: more than {percent(threshold)} in total.
          </p>
        </section>
      </div>
      <p className="company-ownership-text" aria-live="polite">
        {person && company
          ? explain(person.name, paths, control.complete)
          : 'Select a person to see how their share adds up.'}
      </p>
    </div>
  )
}

type Holding = Share & { id: string }
type Path = readonly Holding[]
type Data = ReturnType<typeof clean>
type Control = ReturnType<typeof findControl>

/** Leaves out unknown owners, wrong percentages and own shares. */
function clean(owners: readonly Owner[], shares: readonly Share[]) {
  const byId = new Map(owners.map((owner) => [owner.id, owner]))
  const merged = new Map<string, Holding>()
  for (const { ownerId, companyId, percent } of shares) {
    if (!byId.has(ownerId) || byId.get(companyId)?.kind !== 'company') continue
    if (!(percent > 0) || ownerId === companyId) continue
    const id = JSON.stringify([ownerId, companyId])
    const before = merged.get(id)?.percent ?? 0
    merged.set(id, { id, ownerId, companyId, percent: before + percent })
  }
  return { byId, shares: [...merged.values()] }
}

const MAX_STEPS = 20_000

/**
 * Walks up from a company to every person. The share of a person is the sum of
 * all paths, and a path is the product of its percentages. A path never visits
 * a company twice, so cross-holdings count once.
 */
function findControl({ byId, shares }: Data, companyId: string) {
  const into = groupBy(shares, (share) => share.companyId)
  const found = new Map<string, Path[]>()
  const open: Path[] = (into.get(companyId) ?? []).map((share) => [share])
  let steps = 0
  for (; steps < Math.min(open.length, MAX_STEPS); steps++) {
    const path = open[steps]!
    const { ownerId } = path[0]!
    if (byId.get(ownerId)!.kind === 'person')
      found.set(ownerId, [...(found.get(ownerId) ?? []), path])
    for (const share of into.get(ownerId) ?? [])
      if (!path.some(({ companyId }) => companyId === share.ownerId))
        open.push([share, ...path])
  }
  const people = [...found]
    .map(([id, paths]) => ({
      id,
      paths: paths.sort((a, b) => product(b) - product(a)),
      total: paths.reduce((sum, path) => sum + product(path), 0)
    }))
    .sort((a, b) => b.total - a.total)
  const rest = 100 - people.reduce((sum, { total }) => sum + total, 0)
  return { people, rest: Math.max(0, rest), complete: steps === open.length }
}

const product = (path: Path) =>
  path.reduce((share, { percent }) => (share * percent) / 100, 100)

const percent = (value: number) =>
  `${value.toLocaleString('en', { maximumFractionDigits: 1 })}\u00a0%`

function explain(name: string, paths: readonly Path[], complete: boolean) {
  if (paths.length === 0) return `${name} holds no share.`
  const total = paths.reduce((sum, path) => sum + product(path), 0)
  const parts = paths
    .slice(0, 5)
    .map((path) => path.map((share) => percent(share.percent)).join(' × '))
  if (paths.length > 5) parts.push(`${paths.length - 5} more paths`)
  const holds = `${name} holds ${complete ? '' : 'at least '}${percent(total)}`
  return paths.length === 1 && paths[0]!.length === 1
    ? `${holds} directly.`
    : `${holds}: ${parts.join(' + ')}`
}

// From here on: places for the cards and corners for the lines.
type Point = { x: number; y: number }
type Size = (typeof SIZES)['wide']
/** The corners of a line from top to bottom. `up` puts the arrow on top. */
type Route = { points: Point[]; up: boolean; text: string }
/** A card, or a free lane where a long line passes a row of cards. */
type Item = { x: number; row: number; width: number; lane: boolean }
type Step = { from: Item; to: Item; up: boolean; port: number; line: Line }
/** Lines from the same owner share one line until they part. */
type Line = { x: number; ports: number[]; y: number }

function toGraph({ byId, shares }: Data, size: Size) {
  const { items, routes, tops } = arrange([...byId.keys()], shares, size)
  return {
    nodes: [...byId.values()].map((owner) => {
      const { x, row, width } = items.get(owner.id)!
      return {
        id: owner.id,
        label: `${owner.name}, ${owner.kind}`,
        data: owner,
        position: { x, y: tops[row]! + size.card.height / 2 },
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width, height: size.card.height }
        }
      }
    }),
    edges: shares.map((share) => ({
      id: share.id,
      source: share.ownerId,
      target: share.companyId,
      directed: true,
      data: routes.get(share.id)!
    }))
  }
}

/** Places owners above their companies and finds a way for every line. */
function arrange(ids: string[], shares: readonly Holding[], size: Size) {
  // Owners first. In a circle, the one with the fewest open owners is next.
  const open = new Map(ids.map((id) => [id, 0]))
  for (const { companyId } of shares)
    open.set(companyId, open.get(companyId)! + 1)
  const from = groupBy(shares, ({ ownerId }) => ownerId)
  const order = new Map<string, number>()
  while (open.size > 0) {
    let next = ''
    let fewest = Infinity
    for (const [id, count] of open)
      if (count < fewest) [next, fewest] = [id, count]
    open.delete(next)
    order.set(next, order.size)
    for (const { companyId } of from.get(next) ?? [])
      if (open.has(companyId)) open.set(companyId, open.get(companyId)! - 1)
  }

  // A line against that order runs up. For the places it counts as down.
  const links = shares.map(({ id, ownerId, companyId, percent: value }) => {
    const up = order.get(ownerId)! > order.get(companyId)!
    const [upper, lower] = up ? [companyId, ownerId] : [ownerId, companyId]
    return { id, upper, lower, up, text: percent(value) }
  })
  const below = groupBy(links, ({ upper }) => upper)
  const above = groupBy(links, ({ lower }) => lower)
  const levels: string[][] = []
  const levelOf = new Map<string, number>()
  for (const id of [...order.keys()].reverse()) {
    const under = (below.get(id) ?? []).map((l) => levelOf.get(l.lower)!)
    const level = under.reduce((max, value) => Math.max(max, value + 1), 0)
    levelOf.set(id, level)
    ;(levels[level] ??= []).unshift(id)
  }

  // Long rows are split. Cards grow with the number of percentages.
  const items = new Map<string, Item>()
  const rows: Item[][] = []
  for (const level of levels.reverse())
    for (let i = 0; i < level.length; i += size.columns)
      rows.push(
        level.slice(i, i + size.columns).map((id) => {
          const ups = (below.get(id) ?? []).filter(({ up }) => up).length
          const ports = Math.max(above.get(id)?.length ?? 0, 1 + 2 * ups)
          const width = Math.max(size.card.width, ports * size.percent.width)
          const item = { x: 0, row: rows.length, width, lane: false }
          items.set(id, item)
          return item
        })
      )
  const steps = new Map<string, Step[]>()
  for (const { id, upper, lower, up } of links) {
    const end = items.get(lower)!
    const way: Step[] = []
    for (let from = items.get(upper)!; from !== end;) {
      const row = from.row + 1
      const lane = { x: 0, row, width: size.lane, lane: true }
      const to = row === end.row ? end : lane
      if (to === lane) rows[row]!.push(lane)
      way.push({ from, to, up, port: 0, line: { x: 0, ports: [], y: 0 } })
      from = to
    }
    steps.set(id, way)
  }
  const all = [...steps.values()].flat()
  placeRows(rows, all, size.gap)

  const tops: number[] = []
  let y = 0
  rows.forEach((row, index) => {
    tops.push(y)
    y += size.card.height
    const own = all.filter(({ from }) => from.row === index)
    // Percentages of lines that run up stand below the card.
    if (own.some(({ from, up }) => up && !from.lane))
      y += size.percent.height + size.arrow
    y += size.start
    const tracks = drawLines(row, own, size, y)
    y += tracks * size.track + size.percent.height + size.arrow
  })

  const routes = new Map<string, Route>()
  for (const { id, up, text } of links) {
    const way = steps.get(id)!
    const first = way[0]!
    const last = way.at(-1)!
    const points = [
      { x: first.line.x, y: tops[first.from.row]! + size.card.height },
      ...way.flatMap(({ line, port }) => [
        { x: line.x, y: line.y },
        { x: port, y: line.y }
      ]),
      { x: last.port, y: tops[last.to.row]! }
    ]
    routes.set(id, { points, up, text })
  }
  return { items, routes, tops }
}

/** Sorts every row to avoid crossings and moves cards towards their lines. */
function placeRows(rows: Item[][], steps: readonly Step[], gap: number) {
  const up = groupBy(steps, ({ to }) => to)
  const down = groupBy(steps, ({ from }) => from)
  // No row is wider than the widest one needs to be.
  const widthOf = (row: Item[]) =>
    row.reduce((sum, { width }) => sum + width + gap, -gap)
  const edge = Math.max(0, ...rows.map(widthOf)) / 2
  const spread = (row: Item[], wish: (item: Item) => number) => {
    // Neighbors that want the same place form a block around their middle.
    const blocks: { sum: number; items: [Item, number][] }[] = []
    let offset = 0
    row.forEach((item, i) => {
      if (i > 0) offset += (row[i - 1]!.width + item.width) / 2 + gap
      let block = {
        sum: wish(item) - offset,
        items: [[item, offset]] as [Item, number][]
      }
      const middle = (b: typeof block) => b.sum / b.items.length
      while (blocks.length > 0 && middle(blocks.at(-1)!) >= middle(block)) {
        const { sum, items } = blocks.pop()!
        block = { sum: sum + block.sum, items: [...items, ...block.items] }
      }
      blocks.push(block)
    })
    const min = row[0]!.width / 2 - edge
    const max = min + 2 * edge - widthOf(row)
    for (const { sum, items } of blocks) {
      const x = Math.min(max, Math.max(min, sum / items.length))
      for (const [item, offset] of items) item.x = x + offset
    }
  }
  // Try several starts and keep the one with the fewest crossings.
  let best = Infinity
  let places: { row: Item[]; xs: number[] }[] = []
  for (let start = 0; start < (steps.length > 200 ? 1 : 8); start++) {
    for (const row of rows) {
      row.push(...row.splice(0, start % row.length))
      spread(row, () => 0)
    }
    for (let round = 0; round < 24; round++) {
      const isDown = round % 2 === 0
      for (const row of isDown ? rows : [...rows].reverse()) {
        const wish = new Map(
          row.map((item) => {
            const near = isDown
              ? up.get(item)?.map(({ from }) => from.x)
              : down.get(item)?.map(({ to }) => to.x)
            const sum = near?.reduce((sum, x) => sum + x, 0) ?? item.x
            return [item, sum / (near?.length ?? 1)]
          })
        )
        if (round < 16) row.sort((a, b) => wish.get(a)! - wish.get(b)!)
        spread(row, (item) => wish.get(item)!)
      }
      let score = 0
      // Too slow to count for thousands of lines: the last round wins.
      for (const { from, to } of steps.length > 2000 ? [] : steps) {
        score += Math.abs(from.x - to.x)
        for (const other of steps)
          if (other.from.row === from.row)
            if ((other.from.x - from.x) * (other.to.x - to.x) < 0) score += 500
      }
      if (score > best) continue
      best = score
      places = rows.map((row) => ({ row: [...row], xs: row.map(({ x }) => x) }))
    }
  }
  places.forEach(({ row, xs }, i) => {
    rows[i] = row
    row.forEach((item, j) => (item.x = xs[j]!))
  })
}

/** Gives every line between two rows its own height. Returns their number. */
function drawLines(row: Item[], steps: Step[], size: Size, top: number) {
  for (const into of groupBy(steps, ({ to }) => to).values())
    into
      .sort((a, b) => a.from.x - b.from.x)
      .forEach((step, i) => {
        step.port = step.to.x + (i - (into.length - 1) / 2) * size.percent.width
      })
  const lines: Line[] = []
  for (const from of row) {
    const own = steps.filter((step) => step.from === from)
    const [ups, downs] = [true, false].map((up) =>
      own.filter((step) => step.up === up && !from.lane)
    )
    const groups = from.lane ? [own] : [downs!, ...ups!.map((step) => [step])]
    groups.forEach((group, i) => {
      if (group.length === 0) return
      const ports = group.map((step) => step.port)
      const line = { x: from.x + i * size.percent.width, ports, y: top }
      if (!from.lane) {
        // Straight if almost straight, and never on the line of another owner.
        const close = ports.find((x) => Math.abs(x - line.x) < 16)
        const others = steps.filter((step) => !group.includes(step))
        if (close !== undefined) line.x = close
        else if (others.some((step) => Math.abs(step.port - line.x) < 8))
          line.x += 12
      }
      for (const step of group) step.line = line
      if (ports.some((x) => x !== line.x)) lines.push(line)
    })
  }

  const range = ({ x, ports }: Line) => [
    Math.min(x, ...ports),
    Math.max(x, ...ports)
  ]
  const crossings = (upper: Line, lower: Line) => {
    const [a, b] = range(upper)
    const [c, d] = range(lower)
    const same = upper.ports.some((x) => Math.abs(x - lower.x) < 8)
    return (
      upper.ports.filter((x) => x > c! && x < d!).length +
      (lower.x > a! && lower.x < b! ? 1 : 0) +
      (same ? 100 : 0)
    )
  }
  for (let round = 0; round < Math.min(lines.length, 40); round++)
    for (let i = 1; i < lines.length; i++) {
      const [a, b] = [lines[i - 1]!, lines[i]!]
      if (crossings(b, a) < crossings(a, b)) [lines[i - 1], lines[i]] = [b, a]
    }
  let count = 0
  lines.forEach((line, i) => {
    const [left, right] = range(line)
    let track = 0
    for (const other of lines.slice(0, i)) {
      const [a, b] = range(other)
      if (a! < right! + 8 && b! > left! - 8)
        track = Math.max(track, (other.y - top) / size.track + 1)
    }
    line.y = top + track * size.track
    count = Math.max(count, track + 1)
  })
  return count
}

function groupBy<T, K>(list: readonly T[], keyOf: (item: T) => K) {
  const groups = new Map<K, T[]>()
  for (const item of list) {
    const group = groups.get(keyOf(item))
    if (group) group.push(item)
    else groups.set(keyOf(item), [item])
  }
  return groups
}

/** The places are already in the graph, together with the lines. */
const givenPlaces: GraphLayout<Owner, Route> = {
  name: 'company-ownership',
  run: ({ nodes }) => ({
    positions: nodes.map(({ id, key, position }) => ({
      id,
      key,
      position: position ?? { x: 0, y: 0 }
    })),
    bounds: null
  })
}
const fit = { padding: 32, extent: 'rendered', maxZoom: 1 } as const
const fitPhone = { ...fit, padding: 6 }

function createLook(
  mode: 'light' | 'dark',
  narrow: boolean,
  { people }: Control
) {
  const colors = LOOK[mode]
  const { theme } = createAtlasTheme(mode)
  const size = narrow ? SIZES.phone : SIZES.wide
  const { height } = size.card
  const radius = narrow ? 11 : 18

  const card: CanvasNodeVisual<Owner, Route> = {
    bounds: ({ size: { width } }) => ({
      minX: -width / 2,
      minY: -height / 2,
      maxX: width / 2,
      maxY: height / 2
    }),
    // The origin is the center of the card.
    draw(context, { node }) {
      const { id, name, kind, country } = node.data!
      const icon = radius + (narrow ? 8 : 13) - node.size.width / 2
      context.fillStyle = colors[kind]
      context.globalAlpha *= 0.16
      context.beginPath()
      if (kind === 'person') context.arc(icon, 0, radius, 0, Math.PI * 2)
      else context.roundRect(icon - radius, -radius, radius * 2, radius * 2, 5)
      context.fill()
      context.globalAlpha /= 0.16
      drawIcon(context, kind, icon, radius / 18)

      const left = icon + radius + (narrow ? 7 : 11)
      const room = node.size.width / 2 - left - (kind === 'person' ? 12 : 6)
      const total = people.find((person) => person.id === id)?.total
      const detail =
        kind === 'company' ? country : total && `${percent(total)} in total`
      context.textAlign = 'left'
      context.textBaseline = 'middle'
      context.fillStyle = colors.name
      context.font = `650 ${narrow ? 13 : 14}px ${FONT}`
      if (narrow) {
        // Two short lines instead of a name and a detail.
        const [first = '', ...others] = name.split(' ')
        const rest = others.join(' ')
        context.fillText(shorten(context, first, room), left, rest ? -7.5 : 0)
        context.fillText(shorten(context, rest, room), left, 8.5)
        return
      }
      context.fillText(shorten(context, name, room), left, detail ? -9 : 0)
      if (!detail) return
      context.fillStyle = colors.detail
      context.font = `12px ${FONT}`
      context.fillText(shorten(context, detail, room), left, 10)
    },
    hitTest: () => true
  }

  const line: CanvasEdgeVisual<Owner, Route> = {
    bounds(visual) {
      const points = onScreen(visual)
      const xs = points.map(({ x }) => x)
      const ys = points.map(({ y }) => y)
      return {
        minX: Math.min(...xs) - 30,
        minY: Math.min(...ys) - 4,
        maxX: Math.max(...xs) + 30,
        maxY: Math.max(...ys) + 4
      }
    },
    draw(context, visual) {
      const { edge, snapshot } = visual
      const { zoom } = snapshot.viewport
      const { up, text } = edge.data!
      const active = snapshot.interaction.highlightedEdgeIds?.includes(edge.id)
      // Keeps the shared part of a highlighted line on top of the others.
      if (!active) context.globalCompositeOperation = 'destination-over'
      const points = onScreen(visual)
      if (up) points.reverse()
      const end = points.at(-1)!
      // From the arrow back to the start.
      const back = (up ? 1 : -1) * zoom
      const label = end.y + back * (size.arrow + size.percent.height / 2)
      context.lineWidth = edge.style.strokeWidth
      context.lineJoin = 'round'
      context.beginPath()
      for (const { x, y } of points.slice(0, -1)) context.lineTo(x, y)
      context.lineTo(end.x, end.y + back * (size.arrow + size.percent.height))
      context.moveTo(end.x, end.y + back * size.arrow)
      context.lineTo(end.x, end.y + back * 6)
      context.stroke()
      context.fillStyle = context.strokeStyle
      context.beginPath()
      context.moveTo(end.x, end.y + back)
      context.lineTo(end.x - 4.5 * zoom, end.y + back * 8)
      context.lineTo(end.x + 4.5 * zoom, end.y + back * 8)
      context.fill()
      context.fillStyle = active ? colors.path : colors.name
      context.font = `${active ? 700 : 550} ${13 * zoom}px ${FONT}`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(text, end.x, label)
    },
    // Lines only connect. They are not selected.
    hitTest: () => false
  }

  const shape = (kind: Owner['kind']) => ({
    id: kind,
    when: (node: { data?: Owner }) => node.data?.kind === kind,
    appearance: {
      node: {
        shape:
          kind === 'person' ? ('pill' as const) : ('rounded-rect' as const),
        fill: colors.card,
        stroke: colors.border,
        strokeWidth: 1
      },
      label: { visible: false }
    }
  })
  return {
    theme: { ...theme, backgroundColor: 'transparent' },
    styleRules: {
      nodes: [shape('person'), shape('company')],
      edges: [
        {
          id: 'line',
          appearance: { edge: { stroke: colors.line, strokeWidth: 1.5 } }
        }
      ]
    },
    interactionStyles: {
      hover: { node: { stroke: colors.path } },
      focus: { node: { stroke: colors.path, strokeWidth: 3 } },
      selection: { node: { stroke: colors.path, strokeWidth: 2 } },
      highlight: {
        node: { stroke: colors.path, strokeWidth: 1.5 },
        edge: { stroke: colors.path, strokeWidth: 2 }
      },
      dimmed: { node: { opacity: 1 }, edge: { opacity: 1 } }
    },
    visuals: { node: () => card, edge: () => line }
  }
}

/** The corners of a line in screen pixels. */
const onScreen = ({ edge, snapshot }: CanvasEdgeVisualContext<Owner, Route>) =>
  edge.data!.points.map((point) => worldToScreen(snapshot.viewport, point))

/** Head and shoulders for a person, a house with windows for a company. */
function drawIcon(
  context: CanvasRenderingContext2D,
  kind: Owner['kind'],
  x: number,
  scale: number
) {
  context.save()
  context.translate(x, 0)
  context.scale(scale, scale)
  context.beginPath()
  if (kind === 'person') {
    context.arc(0, -4.5, 4.5, 0, Math.PI * 2)
    context.moveTo(-8, 9)
    context.arc(0, 9, 8, Math.PI, 0)
  } else {
    context.rect(-7, -9, 14, 18)
    for (const [left, top] of [
      [-4, -6],
      [1, -6],
      [-4, -1],
      [1, -1]
    ] as const)
      context.rect(left, top, 3, 3)
    context.rect(-1.5, 4.5, 3, 4.5)
  }
  context.fill('evenodd')
  context.restore()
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

function shorten(context: CanvasRenderingContext2D, text: string, max: number) {
  if (context.measureText(text).width <= max) return text
  let end = text.length
  while (end > 0 && context.measureText(text.slice(0, end) + '…').width > max)
    end--
  return text.slice(0, end).trimEnd() + '…'
}
