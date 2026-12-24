'use client'

import { useMemo, useRef, useState } from 'react'
import {
  Graph,
  GraphControls,
  GraphPanel,
  type GraphRef
} from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasNodeVisual,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import './database-schema.css'

export interface Column {
  name: string
  type: string
  primaryKey?: boolean
  nullable?: boolean
  /** The column that this foreign key points to. */
  references?: { table: string; column: string }
}

export interface Table {
  /** Must be unique. */
  name: string
  columns: readonly Column[]
}

export interface DatabaseSchemaProps {
  /** Your data. Keep the array stable, for example with `useMemo`. */
  tables: readonly Table[]
  theme?: 'light' | 'dark'
  onSelect?: (table: Table | undefined) => void
}

// Change the look here.
const CARD = { width: 216, header: 36, row: 25, radius: 8 }
const GAP = { column: 88, row: 36 }
/** Distance of the lines from the cards and from each other. */
const LINE = { stub: 22, lane: 11, margin: 8, radius: 8 }
const FONT = 'system-ui, sans-serif'
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
const LOOK = {
  light: {
    background: '#f7f9fd',
    card: '#ffffff',
    header: '#edf1fa',
    border: '#d5dceb',
    name: '#101932',
    type: '#52607a',
    line: '#8d9ab3',
    active: '#324fe5',
    activeRow: '#e6eafd',
    key: '#b5620a',
    link: '#4a5fd9'
  },
  dark: {
    background: '#0d1426',
    card: '#17223a',
    header: '#223150',
    border: '#33425f',
    name: '#f1f5fb',
    type: '#b0bccf',
    line: '#6f81a5',
    active: '#9bb2ff',
    activeRow: '#2b3b6b',
    key: '#f0ac5c',
    link: '#93a5ff'
  }
}

/** A foreign key, with the places of its two rows in their tables. */
interface Reference {
  id: string
  from: string
  to: string
  fromRow: number
  toRow: number
}

export function DatabaseSchema({
  tables,
  theme = 'light',
  onSelect
}: DatabaseSchemaProps) {
  const view = useRef<GraphRef<Table, Reference>>(null)
  const [selected, setSelected] = useState<string>()
  const [search, setSearch] = useState('')

  const references = useMemo(() => findReferences(tables), [tables])
  const graph = useMemo(() => toGraph(tables, references), [tables, references])
  const look = useMemo(() => createLook(theme), [theme])
  const linkedTo = (name?: string) =>
    references.filter(({ from, to }) => from === name || to === name)
  const linked = linkedTo(selected)

  const select = (name: string | undefined) => {
    setSelected(name)
    onSelect?.(tables.find((table) => table.name === name))
  }
  const find = (name: string) => {
    setSearch(name)
    if (!tables.some((table) => table.name === name)) return
    select(name)
    setSearch('')
    view.current?.centerOnNode(name, { durationMs: 300 })
  }
  /** Phones start at the table with the most references, in readable size. */
  const start = (view: GraphRef<Table, Reference>) => {
    if (!window.matchMedia('(max-width: 640px)').matches) return
    const [main] = [...tables].sort(
      (a, b) => linkedTo(b.name).length - linkedTo(a.name).length
    )
    if (main) view.centerOnNode(main.name, { zoom: 1 })
  }

  return (
    <div className="database-schema" data-theme={theme}>
      <Graph
        ref={view}
        className="database-schema-graph"
        ariaLabel="Database schema"
        graph={graph}
        layout={null}
        fitToViewOnLayout={fit}
        onReady={start}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        visuals={look.visuals}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds }) =>
          select(selectedNodeIds[0]?.toString())
        }
        highlight={{
          highlightedNodeIds: selected
            ? [selected, ...linked.flatMap(({ from, to }) => [from, to])]
            : [],
          highlightedEdgeIds: linked.map(({ id }) => id)
        }}
      >
        <GraphPanel position="top-left">
          <input
            type="search"
            list="database-schema-tables"
            aria-label="Find a table"
            placeholder="Find a table"
            value={search}
            onChange={(event) => find(event.target.value)}
          />
          <datalist id="database-schema-tables">
            {tables.map(({ name }) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </GraphPanel>
        <GraphControls position="bottom-right" />
      </Graph>
      <p className="database-schema-text" aria-live="polite">
        {selected
          ? describe(selected, linked)
          : 'Select a table to see its references.'}
      </p>
    </div>
  )
}

const fit = { padding: 32, extent: 'rendered', maxZoom: 1 } as const

const and = new Intl.ListFormat('en-GB')

/** Such as "orders points to customers. payments and reviews point to it." */
function describe(table: string, linked: readonly Reference[]) {
  const out = new Set(
    linked
      .filter(({ from }) => from === table)
      .map(({ to }) => (to === table ? 'itself' : to))
  )
  const into = new Set(linked.map(({ from }) => from))
  into.delete(table)
  if (!linked.length) return `${table} has no references.`
  const text = out.size ? `${table} points to ${and.format(out)}. ` : ''
  if (!into.size) return text
  const verb = into.size === 1 ? 'points' : 'point'
  return `${text}${and.format(into)} ${verb} to ${text ? 'it' : table}.`
}

/** References to unknown tables or columns are left out. */
function findReferences(tables: readonly Table[]): Reference[] {
  return tables.flatMap(({ name: from, columns }) =>
    columns.flatMap(({ name, references }, fromRow) => {
      const target = tables.find((table) => table.name === references?.table)
      const toRow =
        target?.columns.findIndex(
          (column) => column.name === references?.column
        ) ?? -1
      return target && toRow >= 0
        ? [{ id: `${from}.${name}`, from, to: target.name, fromRow, toRow }]
        : []
    })
  )
}

const heightOf = ({ columns }: Table) =>
  CARD.header + columns.length * CARD.row + 5
/** The middle of a row, from the top of the card. */
const rowY = (row: number) => CARD.header + (row + 0.5) * CARD.row

function toGraph(tables: readonly Table[], references: readonly Reference[]) {
  const places = placeTables(tables, references)
  return {
    nodes: tables.map((table) => {
      const height = heightOf(table)
      const { x, top } = places.get(table.name)!
      return {
        id: table.name,
        label: `${table.name}, ${table.columns.length} columns`,
        data: table,
        position: { x, y: top + height / 2 },
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: CARD.width, height }
        }
      }
    }),
    edges: references.map((reference) => ({
      id: reference.id,
      source: reference.from,
      target: reference.to,
      directed: true,
      data: reference
    }))
  }
}

/** Places every table to the right of the tables it points to. */
function placeTables(
  tables: readonly Table[],
  references: readonly Reference[]
) {
  const levels = new Map<string, number>()
  const levelOf = (name: string): number => {
    if (!levels.has(name)) {
      levels.set(name, 0) // Ends circles.
      const targets = references.filter(
        ({ from, to }) => from === name && to !== name
      )
      levels.set(name, Math.max(0, ...targets.map((r) => levelOf(r.to) + 1)))
    }
    return levels.get(name)!
  }
  tables.forEach(({ name }) => levelOf(name))
  const columns = [...new Set(levels.values())]
    .sort((a, b) => a - b)
    .map((level) => tables.filter(({ name }) => levels.get(name) === level))
  const places = new Map<string, { x: number; top: number }>()
  columns.forEach((column, i) =>
    column.forEach(({ name }, j) =>
      places.set(name, { x: i * (CARD.width + GAP.column), top: j * 200 })
    )
  )

  /** The top at which most lines of a table would be straight. */
  const wishOf = ({ name }: Table) =>
    median(
      references.flatMap(({ from, to, fromRow, toRow }) => {
        const shift = (toRow - fromRow) * CARD.row
        if (from === to) return []
        if (from === name) return places.get(to)!.top + shift
        return to === name ? places.get(from)!.top - shift : []
      })
    ) ?? places.get(name)!.top
  for (let round = 0; round < 12; round++)
    for (const column of round % 2 ? [...columns].reverse() : columns) {
      const wishes = column
        .map((table) => ({ table, top: wishOf(table), h: heightOf(table) }))
        .sort((a, b) => a.top + a.h / 2 - b.top - b.h / 2)
      let free = -Infinity
      const tops = wishes.map(({ top, h }) => {
        const own = Math.max(top, free)
        free = own + h + GAP.row
        return own
      })
      // Shares the shift between all tables instead of only pushing down.
      const shift = median(wishes.map(({ top }, i) => tops[i]! - top))!
      wishes.forEach(({ table }, i) => {
        places.get(table.name)!.top = tops[i]! - shift
      })
    }
  // Closes wide gaps between groups of tables without a connection.
  let bottom = Math.min(...[...places.values()].map(({ top }) => top))
  let closed = 0
  for (const table of [...tables].sort(
    (a, b) => places.get(a.name)!.top - places.get(b.name)!.top
  )) {
    const place = places.get(table.name)!
    closed += Math.max(0, place.top - closed - bottom - GAP.row)
    place.top -= closed
    bottom = Math.max(bottom, place.top + heightOf(table))
  }
  return places
}

const median = (values: number[]): number | undefined =>
  values.sort((a, b) => a - b)[values.length >> 1]

type Point = Record<'x' | 'y', number>
/** The top left and the bottom right corner. */
type Box = readonly [Point, Point]
type Snapshot = RenderSnapshot<Table, Reference>

/** Finds the ways of all lines, again only after a table has moved. */
function createRouter() {
  let lastKey = ''
  let routes = new Map<string, Point[]>()
  return ({ nodes, edges }: Snapshot) => {
    const boxes = new Map(
      nodes.map(({ id, data, position: { x, y } }) => {
        const [w, h] = [CARD.width / 2, heightOf(data!) / 2]
        const box: Box = [
          { x: x - w, y: y - h },
          { x: x + w, y: y + h }
        ]
        return [id, box]
      })
    )
    const key = JSON.stringify([...boxes, edges.map(({ data }) => data)])
    if (key === lastKey) return routes
    lastKey = key
    routes = new Map()
    const used: { target: string; way: Point[] }[] = []
    for (const { data } of edges) {
      const { id, from, to, fromRow, toRow } = data!
      const target = `${to} ${toRow}`
      // Lines to the same column may share a way.
      const others = used.filter((line) => line.target !== target)
      const way = findWay(
        boxes.get(from)!,
        boxes.get(to)!,
        rowY(fromRow),
        rowY(toRow),
        [...boxes.values()],
        others.map(({ way }) => way)
      )
      used.push({ target, way })
      routes.set(id, way)
    }
    return routes
  }
}

/**
 * Tries ways with up to three parts between the two stubs and takes the
 * shortest one that stays clear of the tables and of the other lines.
 */
function findWay(
  from: Box,
  to: Box,
  fromRow: number,
  toRow: number,
  boxes: readonly Box[],
  lines: readonly Point[][]
) {
  const start = from[0].y + fromRow
  const end = to[0].y + toRow
  const heights = boxes.flatMap(([a, b]) => [
    a.y - GAP.row / 2,
    b.y + GAP.row / 2
  ])
  const exits = ([a, b]: Box) =>
    [0, 1, 2, 3].flatMap((lane) => {
      const distance = LINE.stub + lane * LINE.lane
      return [
        { edge: a.x, x: a.x - distance },
        { edge: b.x, x: b.x + distance }
      ]
    })
  let best: Point[] = []
  let bestCost = Infinity
  for (const a of exits(from))
    for (const b of exits(to))
      for (const y of [start, end, ...heights]) {
        let cost =
          Math.abs(a.x - a.edge) +
          Math.abs(y - start) +
          Math.abs(b.x - a.x) +
          Math.abs(end - y) +
          Math.abs(b.edge - b.x) +
          (y === start || y === end ? 0 : 40)
        if (cost >= bestCost) continue
        const points = [
          { x: a.edge, y: start },
          { x: a.x, y: start },
          { x: a.x, y },
          { x: b.x, y },
          { x: b.x, y: end },
          { x: b.edge, y: end }
        ]
        for (let i = 1; i < points.length && cost < bestCost; i++) {
          const [p, q] = [points[i - 1]!, points[i]!]
          for (const box of boxes) {
            const own = (i === 1 && box === from) || (i === 5 && box === to)
            if (!own && Math.min(...overlap([p, q], box)) > -LINE.margin)
              cost += 5000
          }
          for (const line of lines)
            for (let j = 1; j < line.length; j++) {
              const [x, y] = overlap([p, q], [line[j - 1]!, line[j]!])
              if (Math.min(x, y) < -6 || (p.x === q.x && p.y === q.y)) continue
              // Lines may cross, but should not run on top of each other.
              cost += Math.max(x, y) > 1 ? 400 : 25
            }
        }
        if (cost < bestCost) [best, bestCost] = [points, cost]
      }
  // Without the parts that have no length.
  return best.filter(
    ({ x, y }, i) => x !== best[i - 1]?.x || y !== best[i - 1]?.y
  )
}

/** How far two boxes or straight lines overlap. Negative is a distance. */
function overlap([p, q]: Box, [r, s]: Box) {
  const along = (axis: 'x' | 'y') =>
    Math.min(Math.max(p[axis], q[axis]), Math.max(r[axis], s[axis])) -
    Math.max(Math.min(p[axis], q[axis]), Math.min(r[axis], s[axis]))
  return [along('x'), along('y')] as const
}

function createLook(mode: 'light' | 'dark') {
  const colors = LOOK[mode]
  const card: CanvasNodeVisual<Table, Reference> = {
    // Draws the body too, because built-in corners grow with the card.
    measuredBody: 'replace',
    bounds: ({ data }) => ({
      minX: -CARD.width / 2,
      minY: -heightOf(data!) / 2,
      maxX: CARD.width / 2,
      maxY: heightOf(data!) / 2
    }),
    // The origin is the center of the card.
    draw(context, { node, snapshot }) {
      const { name, columns } = node.data!
      const { highlightedEdgeIds = [] } = snapshot.interaction
      const { width, header, row, radius } = CARD
      const height = heightOf(node.data!)
      context.translate(-width / 2, -height / 2)
      context.beginPath()
      const line = node.style.strokeWidth
      context.roundRect(line / 2, line / 2, width - line, height - line, radius)
      // Keeps dimmed cards solid where they lie on top of others.
      const { globalAlpha } = context
      context.globalAlpha = 1
      context.fillStyle = colors.background
      context.fill()
      context.globalAlpha = globalAlpha
      context.fillStyle = node.style.fill
      context.fill()
      context.save()
      context.clip()
      context.fillStyle = colors.header
      context.fillRect(0, 0, width, header)
      context.fillStyle = colors.activeRow
      const mark = (i: number) =>
        context.fillRect(0, rowY(i) - row / 2, width, row)
      for (const { id, data } of snapshot.edges)
        if (highlightedEdgeIds.includes(id)) {
          if (data!.from === name) mark(data!.fromRow)
          if (data!.to === name) mark(data!.toRow)
        }
      context.restore()
      context.strokeStyle = node.style.stroke
      context.lineWidth = line
      context.stroke()
      context.textBaseline = 'middle'
      context.fillStyle = colors.name
      context.font = `650 14px ${FONT}`
      context.fillText(shorten(context, name, width - 24), 12, header / 2 + 0.5)
      columns.forEach((column, i) => {
        const y = rowY(i)
        let x = 12
        if (column.primaryKey) {
          context.strokeStyle = colors.key
          drawKey(context, x, y)
          x += 20
        }
        if (column.references) {
          context.strokeStyle = colors.link
          drawLink(context, x, y)
          x += 20
        }
        x = Math.max(x, 32)
        context.font = `12px ${MONO}`
        context.textAlign = 'right'
        context.fillStyle = colors.type
        const type = shorten(
          context,
          column.type + (column.nullable ? '?' : ''),
          88
        )
        context.fillText(type, width - 12, y + 0.5)
        const space = width - 20 - x - context.measureText(type).width
        context.font = `${column.primaryKey ? 600 : 400} 13px ${FONT}`
        context.textAlign = 'left'
        context.fillStyle = colors.name
        context.fillText(shorten(context, column.name, space), x, y + 0.5)
      })
    },
    hitTest: () => true
  }
  const line = createLine()
  return {
    theme: {
      backgroundColor: colors.background,
      node: {
        shape: 'rounded-rect',
        fill: colors.card,
        stroke: colors.border,
        strokeWidth: 1
      },
      edge: { stroke: colors.line, strokeWidth: 1.5 },
      label: { visible: false, fill: colors.name }
    } as const,
    interactionStyles: {
      hover: { node: { stroke: colors.active } },
      focus: { node: { stroke: colors.active, strokeWidth: 3 } },
      selection: { node: { stroke: colors.active, strokeWidth: 2 } },
      highlight: {
        node: { stroke: colors.active, strokeWidth: 1.5 },
        edge: { stroke: colors.active, strokeWidth: 2 }
      },
      dimmed: { node: { opacity: 0.55 }, edge: { opacity: 0.45 } }
    },
    visuals: { node: () => card, edge: () => line }
  }
}

/** Crow's foot at the foreign key, a bar at the column it points to. */
function createLine(): CanvasEdgeVisual<Table, Reference> {
  const router = createRouter()
  /** The way of a line in screen pixels. */
  const way = ({
    edge,
    snapshot
  }: CanvasEdgeVisualContext<Table, Reference>) => {
    const { center, zoom, width, height } = snapshot.viewport
    return router(snapshot)
      .get(String(edge.id))!
      .map(({ x, y }) => ({
        x: (x - center.x) * zoom + width / 2,
        y: (y - center.y) * zoom + height / 2
      }))
  }
  return {
    bounds(visual) {
      const points = way(visual)
      const xs = points.map(({ x }) => x)
      const ys = points.map(({ y }) => y)
      const space = 8 * Math.max(1, visual.snapshot.viewport.zoom)
      return {
        minX: Math.min(...xs) - space,
        minY: Math.min(...ys) - space,
        maxX: Math.max(...xs) + space,
        maxY: Math.max(...ys) + space
      }
    },
    draw(context, visual) {
      const { zoom } = visual.snapshot.viewport
      const points = way(visual)
      const [first, last] = [points[0]!, points.at(-1)!]
      context.lineWidth = visual.edge.style.strokeWidth
      context.lineJoin = 'round'
      context.lineCap = 'round'
      context.beginPath()
      context.moveTo(first.x, first.y)
      for (let i = 1; i < points.length - 1; i++) {
        const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!]
        const radius = Math.min(
          LINE.radius * zoom,
          Math.hypot(b.x - a.x, b.y - a.y) / 2,
          Math.hypot(c.x - b.x, c.y - b.y) / 2
        )
        context.arcTo(b.x, b.y, c.x, c.y, radius)
      }
      context.lineTo(last.x, last.y)
      const out = Math.sign(points[1]!.x - first.x) * zoom
      for (const side of [-5, 5]) {
        context.moveTo(first.x, first.y + side * zoom)
        context.lineTo(first.x + 10 * out, first.y)
      }
      const bar = last.x + Math.sign(points.at(-2)!.x - last.x) * 8 * zoom
      context.moveTo(bar, last.y - 5 * zoom)
      context.lineTo(bar, last.y + 5 * zoom)
      context.stroke()
    },
    // Lines only connect. They are not selected.
    hitTest: () => false
  }
}

function drawKey(context: CanvasRenderingContext2D, x: number, y: number) {
  context.lineWidth = 1.5
  context.beginPath()
  context.arc(x + 3.5, y, 3, 0, Math.PI * 2)
  context.moveTo(x + 6.5, y)
  context.lineTo(x + 13, y)
  context.lineTo(x + 13, y + 3)
  context.moveTo(x + 10, y)
  context.lineTo(x + 10, y + 2.5)
  context.stroke()
}

function drawLink(context: CanvasRenderingContext2D, x: number, y: number) {
  context.save()
  context.translate(x + 6.5, y)
  context.rotate(-Math.PI / 4)
  context.lineWidth = 1.5
  context.beginPath()
  context.roundRect(-7.5, -2.5, 8.5, 5, 2.5)
  context.roundRect(-1, -2.5, 8.5, 5, 2.5)
  context.stroke()
  context.restore()
}

function shorten(context: CanvasRenderingContext2D, text: string, max: number) {
  if (context.measureText(text).width <= max) return text
  let end = text.length
  while (end > 0 && context.measureText(text.slice(0, end) + '…').width > max)
    end--
  return text.slice(0, end).trimEnd() + '…'
}
