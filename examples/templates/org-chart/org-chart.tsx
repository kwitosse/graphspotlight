'use client'

import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  createOrgChartLayout,
  type TeamPlacement
} from '@graphspotlight/layouts'
import {
  Graph,
  GraphControls,
  GraphPanel,
  type GraphRef
} from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  createCanvasEdgeStrokeVisual,
  createCanvasImageCache,
  type CanvasEdgeVisual,
  type CanvasImageAsset,
  traceEdgePath,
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
  /**
   * The address of a square picture. Without one, the card shows initials. A
   * picture from another server needs its permission (CORS).
   */
  photo?: string
  /** Assistants stand beside the line between their manager and the team. */
  assistant?: boolean
  /** How the team of this person stands. Left out, the chart decides. */
  teamPlacement?: TeamPlacement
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
const CARD = { width: 196, height: 60 }
const GAP = { nodeGap: 16, levelGap: 48, indent: 32 }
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
  const photoOf = useMemo(createPhotos, [])
  const look = useMemo(
    () => createLook(theme, teams, photoOf),
    [theme, teams, photoOf]
  )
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
const chartLayout = createOrgChartLayout<Person>({
  assistant: 'assistant',
  placementOf: 'teamPlacement',
  ...GAP
})
/** Everybody below each other, for phones. */
const outlineLayout = createOrgChartLayout<Person>({
  placement: 'stacked',
  ...GAP
})
const layoutOptions = { measureNodes: { padding: 0 } }
// The search field covers the top.
const fit = {
  padding: { top: 64, right: 24, bottom: 24, left: 24 },
  extent: 'rendered',
  maxZoom: 1
} as const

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

/** Loads each picture once. */
function createPhotos() {
  const cache = createCanvasImageCache()
  const photos = new Map<string, CanvasImageAsset>()
  return (url: string | undefined, onLoad: () => void) => {
    if (!url) return undefined
    let photo = photos.get(url)
    if (!photo) {
      photo = cache.acquire(url)
      photos.set(url, photo)
    }
    const state = photo.getState()
    if (state.status === 'loading') photo.subscribe(onLoad)
    return state.status === 'ready' ? state.source : undefined
  }
}

function createLook(
  mode: 'light' | 'dark',
  teams: readonly string[],
  photoOf: ReturnType<typeof createPhotos>
) {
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
    draw(context, { node, invalidate }) {
      const person = node.data!
      const color = colorOf(person.team)
      const photo = photoOf(person.photo, invalidate)
      const x = left + 32
      context.textBaseline = 'middle'
      context.beginPath()
      context.arc(x, 0, 19, 0, Math.PI * 2)
      if (photo) {
        context.save()
        context.clip()
        context.drawImage(photo, x - 19, -19, 38, 38)
        context.restore()
        context.strokeStyle = color
        context.lineWidth = 2
        context.stroke()
      } else {
        context.fillStyle = color
        context.globalAlpha *= 0.16
        context.fill()
        context.globalAlpha /= 0.16
        context.textAlign = 'center'
        context.font = `650 13px ${FONT}`
        context.fillText(initials(person.name), x, 0.5)
      }
      context.textAlign = 'left'
      context.fillStyle = colors.name
      context.font = `650 14px ${FONT}`
      context.fillText(shorten(context, person.name, 124), left + 60, -9)
      context.fillStyle = colors.role
      context.font = `12px ${FONT}`
      context.fillText(shorten(context, person.role, 124), left + 60, 10)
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
          appearance: {
            edge: {
              stroke: colors.line,
              strokeWidth: 1.5,
              opacity: 1
            }
          }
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

const line: CanvasEdgeVisual<Person> = {
  ...createCanvasEdgeStrokeVisual<Person>(8, (context, visual) => {
    const { edge, geometry, snapshot } = visual
    // Keeps the shared part of a highlighted line on top of the others.
    if (!snapshot.interaction.highlightedEdgeIds.includes(edge.id))
      context.globalCompositeOperation = 'destination-over'
    context.lineWidth = edge.style.strokeWidth
    context.beginPath()
    traceEdgePath(context, geometry)
    context.stroke()
  }),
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
