'use client'

import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphPanel,
  type GraphRef
} from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  type CanvasEdgeVisual,
  type CanvasEdgeVisualContext,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import './org-chart.css'

export interface Person {
  id: string
  name: string
  role: string
  team: string
  /** Leave it out for the person at the top. */
  managerId?: string
}

export interface OrgChartProps {
  /** Your data. Keep the array stable, for example with `useMemo`. */
  people: readonly Person[]
  theme?: 'light' | 'dark'
  /** People whose teams are closed at first. On phones, all but the top. */
  defaultClosed?: readonly string[]
  onSelect?: (person: Person | undefined) => void
}

// Change the look here.
const CARD = { width: 188, height: 60 }
const GAP = { column: 28, row: 14, level: 52, indent: 28 }
const FONT = 'system-ui, sans-serif'
const LOOK = {
  light: {
    card: '#ffffff',
    border: '#d5dceb',
    name: '#101932',
    role: '#52607a',
    line: '#aab5ca',
    path: '#324fe5',
    teams: ['#4a5fd9', '#0f8573', '#b5620a', '#a03fa8', '#c23b52', '#33789e']
  },
  dark: {
    card: '#17223a',
    border: '#33425f',
    name: '#f1f5fb',
    role: '#b0bccf',
    line: '#56678a',
    path: '#9bb2ff',
    teams: ['#93a5ff', '#58cdb8', '#f0ac5c', '#dc93e2', '#ff93a3', '#80c3e6']
  }
}

export function OrgChart({
  people,
  theme = 'light',
  defaultClosed = none,
  onSelect
}: OrgChartProps) {
  const view = useRef<GraphRef<Person>>(null)
  const narrow = useNarrow()
  const [ownClosed, setClosed] = useState<readonly string[]>()
  const [selected, setSelected] = useState<string>()
  const [search, setSearch] = useState('')

  const byId = useMemo(
    () => new Map(people.map((person) => [person.id, person])),
    [people]
  )
  const teams = useMemo(
    () => [...new Set(people.map(({ team }) => team))],
    [people]
  )
  const graph = useMemo(() => toGraph(people), [people])
  const look = useMemo(() => createLook(theme, teams), [theme, teams])
  const closed = useMemo(
    () =>
      ownClosed ??
      (narrow
        ? people.filter((person) => person.managerId).map(({ id }) => id)
        : defaultClosed),
    [ownClosed, narrow, people, defaultClosed]
  )

  /** Everyone from this person up to the top. */
  const chainOf = (id: string | undefined) => {
    const chain: Person[] = []
    for (let person = byId.get(id ?? ''); person;) {
      chain.push(person)
      const next = byId.get(person.managerId ?? '')
      person = next && !chain.includes(next) ? next : undefined
    }
    return chain
  }
  const chain = chainOf(selected)

  const select = (id: string | undefined) => {
    setSelected(id)
    onSelect?.(byId.get(id ?? ''))
  }
  const find = (name: string) => {
    setSearch(name)
    const person = people.find((person) => person.name === name)
    if (!person) return
    // Open every team above, so that the person is visible.
    const above = chainOf(person.managerId).map(({ id }) => id)
    setClosed(closed.filter((id) => !above.includes(id)))
    select(person.id)
    setSearch('')
    // Wait until the opened teams have their places.
    window.setTimeout(
      () => view.current?.centerOnNode(person.id, { durationMs: 300 }),
      100
    )
  }

  return (
    <div className="org-chart" data-theme={theme}>
      <Graph
        ref={view}
        className="org-chart-graph"
        ariaLabel="Organization chart"
        graph={graph}
        layout={narrow ? outlineLayout : chartLayout}
        layoutOptions={layoutOptions}
        fitToViewOnLayout={fit}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={look.styleRules}
        visuals={look.visuals}
        interactive={{ drag: false }}
        collapsible
        collapsedNodeIds={closed}
        onCollapsedNodesChange={(ids) => setClosed(ids.map(String))}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds }) =>
          select(selectedNodeIds[0]?.toString())
        }
        highlight={{
          highlightedNodeIds: chain.map(({ id }) => id),
          highlightedEdgeIds: chain.slice(0, -1).map(({ id }) => id)
        }}
      >
        <GraphPanel position="top-left">
          <input
            type="search"
            list="org-chart-people"
            aria-label="Find a person"
            placeholder="Find a person"
            value={search}
            onChange={(event) => find(event.target.value)}
          />
          <datalist id="org-chart-people">
            {people.map(({ id, name, role }) => (
              <option key={id} value={name}>
                {role}
              </option>
            ))}
          </datalist>
        </GraphPanel>
        <GraphControls position="bottom-right" />
      </Graph>
      <p className="org-chart-path" aria-live="polite">
        {chain.length > 0
          ? chain
              .map(({ name }) => name)
              .reverse()
              .join(' › ')
          : 'Select a person to see who they report to.'}
      </p>
    </div>
  )
}

const none: readonly string[] = []
const chartLayout = createOrgLayout('chart')
const outlineLayout = createOrgLayout('outline')
const layoutOptions = { measureNodes: { padding: 0 } }
const fit = { padding: 40, extent: 'rendered', maxZoom: 1 } as const

/**
 * Places managers next to each other and teams without managers below each
 * other, so that the chart stays narrow. `outline` stacks everybody.
 */
function createOrgLayout(mode: 'chart' | 'outline'): GraphLayout<Person> {
  return {
    name: `org-chart-${mode}`,
    configurationKey: mode,
    run({ nodes, edges }) {
      const reports = new Map<string, string[]>()
      for (const { source, target } of edges)
        reports.set(String(source), [
          ...(reports.get(String(source)) ?? []),
          String(target)
        ])
      const places = new Map<string, { x: number; y: number }>()
      const isLeaf = (id: string) => !reports.has(id)

      /** Places a person with everyone below. Returns the size of the block. */
      const place = (id: string, x: number, y: number) => {
        places.set(id, { x, y })
        const team = (reports.get(id) ?? []).filter((id) => !places.has(id))
        let width = CARD.width
        let bottom = y + CARD.height
        if (mode === 'outline' || team.every(isLeaf)) {
          for (const report of team) {
            const block = place(report, x + GAP.indent, bottom + GAP.row)
            width = Math.max(width, GAP.indent + block.width)
            bottom = block.bottom
          }
        } else {
          const level = bottom + GAP.level
          let left = x
          for (const report of team) {
            const block = place(report, left, level)
            left += block.width + GAP.column
            bottom = Math.max(bottom, block.bottom)
          }
          width = Math.max(width, left - GAP.column - x)
          // Above the middle of the team.
          const first = places.get(team[0]!)!.x
          const last = places.get(team.at(-1)!)!.x
          places.set(id, { x: (first + last) / 2, y })
        }
        return { width, bottom }
      }

      const managed = new Set(edges.map(({ target }) => String(target)))
      let left = 0
      let bottom = 0
      for (const { id } of nodes)
        if (!managed.has(String(id))) {
          const block = place(String(id), left, 0)
          left += block.width + GAP.column
          bottom = Math.max(bottom, block.bottom)
        }
      const width = left - GAP.column
      return {
        positions: nodes.map(({ id, key }) => {
          const { x, y } = places.get(String(id)) ?? { x: 0, y: 0 }
          return {
            id,
            key,
            position: { x: x + CARD.width / 2, y: y + CARD.height / 2 }
          }
        }),
        bounds: {
          minX: 0,
          minY: 0,
          maxX: width,
          maxY: bottom,
          width,
          height: bottom
        }
      }
    }
  }
}

function toGraph(people: readonly Person[]) {
  const known = new Set(people.map(({ id }) => id))
  return {
    nodes: people.map((person) => ({
      id: person.id,
      label: `${person.name}, ${person.role}`,
      data: person,
      attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: CARD }
    })),
    edges: people.flatMap(({ id, managerId }) =>
      managerId !== undefined && known.has(managerId)
        ? [{ id, source: managerId, target: id, directed: true }]
        : []
    )
  }
}

function createLook(mode: 'light' | 'dark', teams: readonly string[]) {
  const colors = LOOK[mode]
  const { theme } = createAtlasTheme(mode)
  const colorOf = (team: string) =>
    colors.teams[teams.indexOf(team) % colors.teams.length]!

  const { width, height } = CARD
  const left = -width / 2
  const top = -height / 2
  const card: CanvasNodeVisual<Person> = {
    bounds: () => ({ minX: left, minY: top, maxX: -left, maxY: -top }),
    // The origin is the center of the card.
    draw(context, { node }) {
      const person = node.data!
      const color = colorOf(person.team)
      context.fillStyle = color
      context.globalAlpha *= 0.16
      context.beginPath()
      context.arc(left + 32, 0, 19, 0, Math.PI * 2)
      context.fill()
      context.globalAlpha /= 0.16
      context.textBaseline = 'middle'
      context.textAlign = 'center'
      context.font = `650 13px ${FONT}`
      context.fillText(initials(person.name), left + 32, 0.5)
      context.textAlign = 'left'
      context.fillStyle = colors.name
      context.font = `650 14px ${FONT}`
      context.fillText(shorten(context, person.name, 116), left + 60, -9)
      context.fillStyle = colors.role
      context.font = `12px ${FONT}`
      context.fillText(shorten(context, person.role, 116), left + 60, 10)
    },
    hitTest: () => true
  }
  return {
    theme: { ...theme, backgroundColor: 'transparent' },
    styleRules: {
      nodes: [
        {
          id: 'card',
          appearance: {
            node: {
              shape: 'rounded-rect' as const,
              fill: colors.card,
              stroke: colors.border,
              strokeWidth: 1
            },
            label: { visible: false }
          }
        }
      ],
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

/** A line with corners from a manager to a report, in screen pixels. */
function corners({
  edge: { sourcePoint: from, targetPoint: to },
  snapshot: { viewport }
}: CanvasEdgeVisualContext<Person>) {
  const point = (x: number, y: number) => ({
    x: (x - viewport.center.x) * viewport.zoom + viewport.width / 2,
    y: (y - viewport.center.y) * viewport.zoom + viewport.height / 2
  })
  const bottom = from.y + CARD.height / 2
  // A report in a stack is entered from the left, others from above.
  if (to.x - from.x === GAP.indent) {
    const x = to.x - (CARD.width + GAP.indent) / 2
    return [
      point(x, bottom),
      point(x, to.y),
      point(to.x - CARD.width / 2, to.y)
    ]
  }
  const top = to.y - CARD.height / 2
  const middle = top - GAP.level / 2
  return [
    point(from.x, bottom),
    point(from.x, middle),
    point(to.x, middle),
    point(to.x, top)
  ]
}

const line: CanvasEdgeVisual<Person> = {
  bounds(visual) {
    const points = corners(visual)
    const xs = points.map(({ x }) => x)
    const ys = points.map(({ y }) => y)
    return {
      minX: Math.min(...xs) - 4,
      minY: Math.min(...ys) - 4,
      maxX: Math.max(...xs) + 4,
      maxY: Math.max(...ys) + 4
    }
  },
  draw(context, visual) {
    const { highlightedEdgeIds = [] } = visual.snapshot.interaction
    // Keeps the shared part of a highlighted line on top of the others.
    if (!highlightedEdgeIds.includes(visual.edge.id))
      context.globalCompositeOperation = 'destination-over'
    context.lineWidth = visual.edge.style.strokeWidth
    context.lineJoin = 'round'
    context.beginPath()
    for (const { x, y } of corners(visual)) context.lineTo(x, y)
    context.stroke()
  },
  // Lines only connect. They are not selected.
  hitTest: () => false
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
