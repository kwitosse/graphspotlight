'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import type { GraphLayout } from '@graphspotlight/layouts'
import { Graph, GraphControls } from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  type CanvasEdgeVisual,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import './network-plan.css'

export interface Device {
  id: string
  name: string
  kind: keyof typeof ICONS
  /** Leave it out for devices outside your sites, such as the internet. */
  siteId?: string
  status: 'up' | 'warning' | 'down'
}

export interface Site {
  id: string
  name: string
}

export interface Link {
  id: string
  from: string
  to: string
  /** In Mbit/s. */
  capacity: number
  /** In Mbit/s. */
  load: number
}

export interface NetworkPlanProps {
  /** Your data. Keep the arrays stable, for example with `useMemo`. */
  devices: readonly Device[]
  sites: readonly Site[]
  links: readonly Link[]
  theme?: 'light' | 'dark'
  onSelect?: (device: Device | undefined) => void
}

// Change the look here.
const TILE = { width: 104, height: 80 }
const GAP = { column: 10, row: 72, phoneRow: 36, site: 24, lane: 12 }
const SITE_PADDING = 14
const BUSY = 0.7
const FULL = 0.9
const FONT = 'system-ui, sans-serif'
const LOOK = {
  light: {
    background: '#f7f9fd',
    site: '#5b76c912',
    siteBorder: '#cdd6e6',
    tile: '#ffffff',
    border: '#d5dceb',
    name: '#101932',
    icon: '#52607a',
    pipe: '#d3dbea',
    normal: '#5b76c9',
    busy: '#a86300',
    full: '#c9283f',
    selected: '#324fe5',
    lost: '#fdf0f1',
    onColor: '#ffffff'
  },
  dark: {
    background: '#0d1426',
    site: '#8aa2ee10',
    siteBorder: '#2c3a57',
    tile: '#17223a',
    border: '#33425f',
    name: '#f1f5fb',
    icon: '#b0bccf',
    pipe: '#33425f',
    normal: '#8aa2ee',
    busy: '#f0ac3c',
    full: '#ff7085',
    selected: '#9bb2ff',
    lost: '#2e1d31',
    onColor: '#0d1426'
  }
}

// Line icons on a grid of 24 by 24. Add your own kinds here.
const ICONS = {
  internet:
    'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c4.7 5 4.7 13 0 18M12 3c-4.7 5-4.7 13 0 18',
  firewall:
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M3 9.7h18M3 14.3h18M12 5v4.7M8 9.7v4.6M16 9.7v4.6M12 14.3V19',
  router:
    'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 10V6m-1.7 1.7L12 6l1.7 1.7M12 14v4m-1.7-1.7L12 18l1.7-1.7M6 12h3.5m-1.7-1.7L9.5 12l-1.7 1.7M18 12h-3.5m1.7-1.7L14.5 12l1.7 1.7',
  switch:
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 9.7h10m-2-2 2 2-2 2M17 14.5H7m2-2-2 2 2 2',
  wifi: 'M2.5 9a14.5 14.5 0 0 1 19 0M5.7 12.8a9.6 9.6 0 0 1 12.6 0M8.9 16.4a4.8 4.8 0 0 1 6.2 0M12 20h.01',
  server:
    'M6 3.5h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2M6 13.5h12a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2M8 7h.01M8 17h.01M12 7h4M12 17h4',
  storage:
    'M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  computer:
    'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M12 16v4M8 20h8'
}

export function NetworkPlan({
  devices,
  sites,
  links,
  theme = 'light',
  onSelect
}: NetworkPlanProps) {
  const narrow = useNarrow()
  const [selected, setSelected] = useState<string>()

  const plan = useMemo(
    () => arrange(devices, sites, links, narrow),
    [devices, sites, links, narrow]
  )
  const graph = useMemo(
    () => toGraph(devices, sites, plan.links),
    [devices, sites, plan]
  )
  const groups = useMemo(
    () =>
      sites.map(({ id, name }) => ({
        id,
        label: name,
        nodeIds: devices.filter((d) => blockOf(d) === id).map((d) => d.id)
      })),
    [devices, sites]
  )
  const look = useMemo(() => createLook(theme, plan), [theme, plan])

  const device = devices.find(({ id }) => id === selected)
  const lost = useMemo(
    () => (device ? findLost(devices, plan.links, device) : []),
    [devices, plan, device]
  )
  const cut = new Set(device && [device.id, ...lost.map(({ id }) => id)])

  return (
    <div className="network-plan" data-theme={theme}>
      <Graph
        className="network-plan-graph"
        ariaLabel="Network plan"
        graph={graph}
        layout={plan.layout}
        fitToViewOnLayout={fit}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={look.styleRules}
        visuals={look.visuals}
        groups={groups}
        groupBackground={look.groupBackground}
        collapseControls={false}
        interactive={{ drag: false }}
        selection={{ selectedNodeIds: device ? [device.id] : [] }}
        onSelectionChange={({ selectedNodeIds }) => {
          const id = selectedNodeIds[0]?.toString()
          setSelected(id)
          onSelect?.(devices.find((device) => device.id === id))
        }}
        highlight={{
          highlightedNodeIds: lost.map(({ id }) => id),
          highlightedEdgeIds: plan.links
            .filter(({ from, to }) => cut.has(from) || cut.has(to))
            .map(({ id }) => id)
        }}
      >
        <GraphControls position="top-right" fitOptions={fitAll} />
      </Graph>
      <div className="network-plan-footer">
        <p aria-live="polite">{describe(device, lost)}</p>
        <ul className="network-plan-legend" aria-label="Link load">
          <li>In use</li>
          <li className="busy">Over {BUSY * 100} %</li>
          <li className="full">Over {FULL * 100} %</li>
        </ul>
      </div>
    </div>
  )
}

const fit = { padding: 12, extent: 'positions', maxZoom: 1 } as const
const fitAll = { padding: 32, extent: 'rendered', maxZoom: 1 } as const

function describe(device: Device | undefined, lost: readonly Device[]) {
  if (!device)
    return 'Select a device to see what loses the internet if it fails.'
  const down = device.status === 'down'
  const start = down ? `${device.name} is down:` : `If ${device.name} fails,`
  if (lost.length === 0) return `${start} no other device loses the internet.`
  const names = lost.slice(0, 6).map(({ name }) => name)
  if (lost.length > 6) names.push(`${lost.length - 6} more`)
  const count =
    lost.length === 1 ? '1 device loses' : `${lost.length} devices lose`
  return `${start} ${count} the internet: ${names.join(', ')}.`
}

/** Devices that reach the internet with this device, but not without it. */
function findLost(
  devices: readonly Device[],
  links: readonly Link[],
  failed: Device
) {
  const next = neighbors(links)
  const online = (working: readonly Device[]) => {
    const works = new Set(working.map(({ id }) => id))
    const found = new Set(
      working.filter((d) => d.kind === 'internet').map(({ id }) => id)
    )
    // The loop also visits what it adds.
    for (const id of found)
      for (const other of next.get(id) ?? [])
        if (works.has(other)) found.add(other)
    return found
  }
  const others = devices.filter((d) => d !== failed && d.status !== 'down')
  const before = online([...others, failed])
  const after = online(others)
  return others.filter(({ id }) => before.has(id) && !after.has(id))
}

function neighbors(links: readonly Link[]) {
  const next = new Map<string, string[]>()
  const add = (from: string, to: string) =>
    next.set(from, [...(next.get(from) ?? []), to])
  for (const { from, to } of links) {
    add(from, to)
    add(to, from)
  }
  return next
}

interface Point {
  x: number
  y: number
}
interface Place extends Point {
  row: number
}

const blockOf = ({ kind, siteId }: Device) =>
  kind === 'internet' ? 'internet' : siteId
const shareOf = ({ load, capacity }: Link) => load / Math.max(capacity, 1)
const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1)

/**
 * Places devices in rows by their distance to the internet. Sites stand next
 * to each other, or below each other when `stacked`.
 */
function arrange(
  devices: readonly Device[],
  sites: readonly Site[],
  allLinks: readonly Link[],
  stacked: boolean
) {
  const known = new Set(devices.map(({ id }) => id))
  // Busy links come last, so that they are drawn on top.
  const links = allLinks
    .filter(({ from, to }) => from !== to && known.has(from) && known.has(to))
    .sort((a, b) => shareOf(a) - shareOf(b))

  const next = neighbors(links)
  const depth = new Map<string, number>()
  const measure = (id: string, start: number) => {
    if (!depth.has(id)) depth.set(id, start)
    for (const [id, value] of depth)
      for (const other of next.get(id) ?? [])
        if (!depth.has(other)) depth.set(other, value + 1)
  }
  for (const { id, kind } of devices) if (kind === 'internet') depth.set(id, 0)
  // Devices without a way to the internet start in the first row of a site.
  for (const { id } of devices) measure(id, 1)

  const siteIds = new Set(sites.map(({ id }) => id))
  const siteOf = (device: Device) => {
    const id = blockOf(device)
    return id === 'internet' || siteIds.has(id ?? '') ? id : undefined
  }
  const blocks = ['internet', ...siteIds, undefined]
    .map((id) => devices.filter((device) => siteOf(device) === id))
    .filter((members) => members.length > 0)
    .map((members) => {
      const xs = new Map<string, number>()
      const depths = [...new Set(members.map(({ id }) => depth.get(id)!))]
      depths.sort((a, b) => a - b)
      for (const value of depths) {
        // Below the middle of the neighbors in the row above, side by side.
        const row = members
          .filter(({ id }) => depth.get(id) === value)
          .map(({ id }) => {
            const above = (next.get(id) ?? []).filter((id) => xs.has(id))
            return { id, wish: mean(above.map((id) => xs.get(id)!)) }
          })
          .sort((a, b) => a.wish - b.wish)
        let x = -Infinity
        const line = row.map(
          ({ wish }) => (x = Math.max(wish, x + TILE.width + GAP.column))
        )
        const shift = mean(row.map(({ wish }, i) => wish - line[i]!))
        row.forEach(({ id }, i) => xs.set(id, line[i]! + shift))
      }
      const left = Math.min(...xs.values()) - TILE.width / 2
      const right = Math.max(...xs.values()) + TILE.width / 2
      return { xs, depths, left, width: right - left }
    })

  const between = SITE_PADDING * 2 + GAP.site
  const inline = blocks.filter(({ depths }) => stacked || depths[0] !== 0)
  const widths = inline.map(({ width }) => width)
  const width = stacked
    ? Math.max(0, ...widths)
    : widths.reduce((sum, width) => sum + width + between, -between)
  const level = TILE.height + (stacked ? GAP.phoneRow : GAP.row)
  const places = new Map<string, Place>()
  let left = 0
  let rows = 0
  let bottom = 0
  blocks.forEach(({ xs, depths, ...block }, index) => {
    const centered = stacked || depths[0] === 0
    const x = (centered ? (width - block.width) / 2 : left) - block.left
    if (!centered) left += block.width + between
    for (const [id, own] of xs) {
      const value = depth.get(id)!
      const row = stacked ? rows + depths.indexOf(value) : value
      const space = stacked ? index * SITE_PADDING * 2 : row > 0 ? GAP.site : 0
      const y = row * level + space + TILE.height / 2
      places.set(id, { x: x + own, y, row })
      // A phone starts at the top, with the internet and the first site.
      if (!stacked || index < 2) bottom = Math.max(bottom, y + TILE.height / 2)
    }
    rows += depths.length
  })

  const { routes, lanes } = findRoutes(links, places, width)
  const minX = -SITE_PADDING - lanes.left * GAP.lane
  const maxX = width + SITE_PADDING + lanes.right * GAP.lane
  const maxY = bottom + SITE_PADDING
  const layout: GraphLayout<Device, Link> = {
    name: 'network-plan',
    run: ({ nodes }) => ({
      positions: nodes.map(({ id, key }) => {
        const { x, y } = places.get(String(id)) ?? { x: 0, y: 0 }
        return { id, key, position: { x, y } }
      }),
      bounds: { minX, minY: 0, maxX, maxY, width: maxX - minX, height: maxY }
    })
  }
  return { links, routes, layout }
}

/**
 * Links run only in the gaps between rows and in lanes beside the sites, so
 * they never cross a tile. A route with two points is drawn as a curve.
 */
function findRoutes(
  links: readonly Link[],
  places: ReadonlyMap<string, Place>,
  width: number
) {
  const all = [...places.values()]
  const ends = links
    .map(({ id, from, to }) => {
      const [a, b] = [places.get(from)!, places.get(to)!]
      const swap = a.row > b.row || (a.row === b.row && a.x > b.x)
      return { id, upper: swap ? b : a, lower: swap ? a : b }
    })
    .sort((a, b) => a.lower.row - a.upper.row - (b.lower.row - b.upper.row))
  /** Spreads links to the next row along the edge, by where they go. */
  const port = (link: string, tile: Place, down: 1 | -1) => {
    const ids = ends
      .map(({ id, upper, lower }) =>
        down > 0
          ? { id, tile: upper, to: lower }
          : { id, tile: lower, to: upper }
      )
      .filter((end) => end.tile === tile && end.to.row === tile.row + down)
      .sort((a, b) => a.to.x - b.to.x)
      .map(({ id }) => id)
    const middle = (ids.length - 1) / 2
    const space = Math.min(16, (TILE.width / 2 - 12) / Math.max(middle, 1))
    return {
      x: tile.x + (ids.indexOf(link) - middle) * space,
      y: tile.y + (down * TILE.height) / 2
    }
  }

  const routes = new Map<string, readonly Point[]>()
  const lanes = { left: 0, right: 0 }
  for (const { id, upper, lower } of ends) {
    const isBetween = ({ row, x }: Place) =>
      row === upper.row && x > upper.x && x < lower.x
    /** Through the gap above (-1) or below (1) a tile, to another x. */
    const gap = (tile: Place, x: number, down: number) => {
      const y = tile.y + down * (TILE.height / 2 + 14)
      const start = { x: tile.x, y: tile.y + (down * TILE.height) / 2 }
      return [start, { x: tile.x, y }, { x, y }]
    }
    if (lower.row - upper.row === 1)
      routes.set(id, [port(id, upper, 1), port(id, lower, -1)])
    else if (upper.row === lower.row) {
      // Several links between the same two devices run below each other.
      const twins = ends.filter((e) => e.upper === upper && e.lower === lower)
      const y = upper.y + twins.findIndex((twin) => twin.id === id) * 14
      routes.set(
        id,
        all.some(isBetween)
          ? [...gap(upper, lower.x, 1), gap(lower, lower.x, 1)[0]!]
          : [
              { x: upper.x + TILE.width / 2, y },
              { x: lower.x - TILE.width / 2, y }
            ]
      )
    } else {
      const side = upper.row === 0 ? 'left' : 'right'
      const sign = side === 'left' ? -1 : 1
      const lane = lanes[side]++
      const x =
        (side === 'left' ? 0 : width) +
        sign * (SITE_PADDING + (lane + 0.8) * GAP.lane)
      const leave = (tile: Place, down: number) => {
        const y = tile.y + 12 - lane * 10
        return all.some((t) => t.row === tile.row && (t.x - tile.x) * sign > 0)
          ? gap(tile, x, down)
          : [
              { x: tile.x + (sign * TILE.width) / 2, y },
              { x, y }
            ]
      }
      routes.set(id, [...leave(upper, 1), ...leave(lower, -1).reverse()])
    }
  }
  return { routes, lanes }
}

function toGraph(
  devices: readonly Device[],
  sites: readonly Site[],
  links: readonly Link[]
) {
  const siteName = new Map(sites.map(({ id, name }) => [id, name]))
  return {
    nodes: devices.map((device) => ({
      id: device.id,
      label: [device.name, siteName.get(device.siteId ?? ''), device.status]
        .filter(Boolean)
        .join(', '),
      data: device,
      attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: TILE }
    })),
    edges: links.map((link) => ({
      id: link.id,
      source: link.from,
      target: link.to,
      label: `${link.load} of ${link.capacity} Mbit/s in use`,
      data: link
    }))
  }
}

function createLook(
  mode: 'light' | 'dark',
  { routes }: Pick<ReturnType<typeof arrange>, 'routes'>
) {
  const colors = LOOK[mode]
  const { theme } = createAtlasTheme(mode)
  const [right, bottom] = [TILE.width / 2, TILE.height / 2]

  const pill = (
    context: CanvasRenderingContext2D,
    text: string,
    { x, y }: Point,
    color: string,
    size: number
  ) => {
    context.font = `600 ${size}px ${FONT}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const width = context.measureText(text).width + size * 1.2
    context.fillStyle = color
    context.beginPath()
    context.roundRect(x - width / 2, y - size * 0.8, width, size * 1.6, size)
    context.fill()
    context.fillStyle = colors.onColor
    context.fillText(text, x, y + 0.5)
  }

  const tile: CanvasNodeVisual<Device, Link> = {
    bounds: () => ({ minX: -right, minY: -bottom, maxX: right, maxY: bottom }),
    // The origin is the center of the tile.
    draw(context, { node, snapshot: { interaction } }) {
      const { name, kind, status } = node.data!
      const lost = interaction.highlightedNodeIds.includes(node.id)
      const failed = interaction.selectedNodeIds.includes(node.id)
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = colors.name
      context.font = `600 14px ${FONT}`
      const lines = wrap(context, name, TILE.width - 10)
      const top = lines.length === 1 ? 15 : 8
      lines.forEach((line, i) => context.fillText(line, 0, top + i * 17))

      const at = { x: 0, y: -18 }
      if (lost) return pill(context, 'No internet', at, colors.full, 13)
      if (failed && status !== 'down')
        pill(context, 'Fails', at, colors.selected, 13)
      else stroke(context, ICONS[kind] ?? ICONS.computer, at, colors.icon)
      if (status === 'up') return
      const corner = { x: right - 15, y: 15 - bottom }
      context.fillStyle = status === 'down' ? colors.full : colors.busy
      context.beginPath()
      context.arc(corner.x, corner.y, 9, 0, Math.PI * 2)
      context.fill()
      stroke(context, MARKS[status], corner, colors.onColor)
    },
    hitTest: () => true
  }

  // A pipe that is as wide as the capacity, filled by the load.
  const pipe: CanvasEdgeVisual<Device, Link> = {
    bounds: ({ snapshot: { viewport } }) => ({
      minX: 0,
      minY: 0,
      maxX: viewport.width,
      maxY: viewport.height
    }),
    draw(context, { edge, snapshot: { viewport, interaction } }) {
      const { width, height, zoom, center } = viewport
      const link = edge.data!
      const points = routes.get(link.id)
      if (!points) return
      // Draw in the same units as the tiles.
      context.translate(width / 2, height / 2)
      context.scale(zoom, zoom)
      context.translate(-center.x, -center.y)
      trace(context, points)
      if (interaction.highlightedEdgeIds.includes(link.id)) {
        context.strokeStyle = colors.icon
        context.lineWidth = 1.5
        context.setLineDash([4, 5])
        return context.stroke()
      }
      const share = shareOf(link)
      const size = 4 + 2.5 * Math.log10(Math.max(link.capacity, 100) / 100)
      context.lineWidth = Math.min(size, 11)
      context.strokeStyle = colors.pipe
      context.stroke()
      if (!(share > 0)) return
      const color =
        share > FULL ? colors.full : share > BUSY ? colors.busy : colors.normal
      context.lineWidth *= Math.min(share, 1)
      context.strokeStyle = color
      context.stroke()
      if (share <= BUSY || zoom < 0.6) return
      // On the last horizontal part, or in the middle of a curve.
      let i = points.length - 1
      while (i > 1 && points[i]!.y !== points[i - 1]!.y) i--
      const at = {
        x: (points[i]!.x + points[i - 1]!.x) / 2,
        y: (points[i]!.y + points[i - 1]!.y) / 2
      }
      const text = `${Math.round(share * 100)} %`
      pill(context, text, at, color, Math.max(12, 12 / zoom))
    },
    // Links only connect. They are not selected.
    hitTest: () => false
  }

  return {
    theme: { ...theme, backgroundColor: colors.background },
    groupBackground: {
      padding: SITE_PADDING,
      fill: colors.site,
      stroke: colors.siteBorder
    },
    styleRules: {
      nodes: [
        {
          id: 'tile',
          appearance: {
            node: {
              shape: 'rounded-rect' as const,
              fill: colors.tile,
              stroke: colors.border,
              strokeWidth: 1
            },
            label: { visible: false }
          }
        }
      ],
      edges: [{ id: 'link', appearance: { label: { visible: false } } }]
    },
    interactionStyles: {
      hover: { node: { stroke: colors.selected } },
      focus: { node: { stroke: colors.selected, strokeWidth: 3 } },
      selection: { node: { stroke: colors.selected, strokeWidth: 2 } },
      highlight: {
        node: { fill: colors.lost, stroke: colors.full, strokeWidth: 1.5 }
      },
      dimmed: { node: { opacity: 1 }, edge: { opacity: 1 } }
    },
    visuals: { node: () => tile, edge: () => pipe }
  }
}

function trace(context: CanvasRenderingContext2D, points: readonly Point[]) {
  const [first, last] = [points[0]!, points.at(-1)!]
  const middle = (first.y + last.y) / 2
  context.beginPath()
  context.moveTo(first.x, first.y)
  if (points.length === 2)
    context.bezierCurveTo(first.x, middle, last.x, middle, last.x, last.y)
  else {
    points.slice(1, -1).forEach(({ x, y }, i) => {
      const next = points[i + 2]!
      context.arcTo(x, y, next.x, next.y, 10)
    })
    context.lineTo(last.x, last.y)
  }
}

const MARKS = { warning: 'M12 7.5v5M12 16h.01', down: 'M9 9l6 6M15 9l-6 6' }

function stroke(
  context: CanvasRenderingContext2D,
  icon: string,
  { x, y }: Point,
  color: string
) {
  context.save()
  context.translate(x - 12, y - 12)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.lineWidth = 1.75
  context.strokeStyle = color
  context.stroke(new Path2D(icon))
  context.restore()
}

/** At most two lines. What does not fit ends with three dots. */
function wrap(context: CanvasRenderingContext2D, text: string, max: number) {
  const fits = (part: string) => context.measureText(part).width <= max
  const words = text.split(' ')
  let count = words.length
  while (count > 1 && !fits(words.slice(0, count).join(' '))) count--
  return [words.slice(0, count), words.slice(count)]
    .map((line) => line.join(' '))
    .filter(Boolean)
    .map((line) => {
      let end = line.length
      while (end > 1 && !fits(line.slice(0, end) + '…')) end--
      return fits(line) ? line : line.slice(0, end).trimEnd() + '…'
    })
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
