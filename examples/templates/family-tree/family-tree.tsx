'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import { createFamilyTreeLayout } from '@graphspotlight/layouts'
import { Graph, GraphControls } from '@graphspotlight/react'
import {
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  createAtlasTheme,
  createCanvasEdgeStrokeVisual,
  traceEdgePath,
  type CanvasEdgeVisual,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import './family-tree.css'

export interface Person {
  id: string
  name: string
  born?: number
  died?: number
  /** IDs that are not in the data are ignored. */
  parentIds?: readonly string[]
  /** One of the two partners is enough. Several partners are a list. */
  partnerId?: string | readonly string[]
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
  layout: createFamilyTreeLayout<Person, Link>({
    partner: 'isPartner',
    born: 'born',
    nodeGap: 32,
    partnerGap: 28,
    levelGap: 72
  })
}
const PHONE = {
  card: { width: 158, height: 54 },
  layout: createFamilyTreeLayout<Person, Link>({
    partner: 'isPartner',
    born: 'born',
    direction: 'LR',
    nodeGap: 20,
    partnerGap: 14,
    levelGap: 36
  })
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
  const { card, layout } = narrow ? PHONE : WIDE
  const family = useMemo(() => readFamily(people), [people])
  const graph = useMemo(() => toGraph(family, card), [family, card])
  const look = useMemo(
    () => createLook(theme, card, family.generation),
    [theme, card, family]
  )

  const ancestors = selected ? relatives(selected, family.parents) : none
  const descendants = selected ? relatives(selected, family.children) : none
  const lines = graph.edges.filter(
    ({ source, target, data }) =>
      !data.isPartner &&
      (target === selected ||
        source === selected ||
        ancestors.has(target) ||
        descendants.has(source))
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
        graph={graph}
        layout={layout}
        layoutOptions={layoutOptions}
        // A phone starts with the first parents and their children.
        fitToViewOnLayout={narrow ? { ...fit, nodeIds: family.first } : fit}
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
const layoutOptions = { measureNodes: { padding: 0 } }
const fit = { padding: 40, extent: 'rendered', maxZoom: 1 } as const

/** Leads from a parent to a child, or connects two partners. */
interface Link {
  isPartner: boolean
}
type Family = ReturnType<typeof readFamily>

/** Checks the records. Unknown IDs are left out. */
function readFamily(people: readonly Person[]) {
  const byId = new Map(people.map((person) => [person.id, person]))
  const partners = new Map<string, string[]>()
  const parents = new Map<string, string[]>()
  const children = new Map<string, string[]>()
  const add = (map: Map<string, string[]>, id: string, other: string) => {
    const list = map.get(id)
    if (!list) map.set(id, [other])
    else if (!list.includes(other)) list.push(other)
  }
  for (const { id, partnerId = [], parentIds = [] } of byId.values()) {
    for (const other of [partnerId].flat())
      if (other !== id && byId.has(other)) {
        add(partners, id, other)
        add(partners, other, id)
      }
    for (const parent of parentIds)
      if (parent !== id && byId.has(parent)) {
        add(parents, id, parent)
        add(children, parent, id)
      }
  }

  /** Counted from the oldest. Partners share the color of their generation. */
  const generation = new Map(people.map(({ id }) => [id, 0]))
  const raise = (id: string, least: number) => {
    // Wrong records can go around in a circle. Nobody is that far down.
    if (generation.get(id)! >= least || least >= people.length) return
    generation.set(id, least)
    for (const other of partners.get(id) ?? []) raise(other, least)
    for (const child of children.get(id) ?? []) raise(child, least + 1)
  }
  for (const id of children.keys())
    for (const child of children.get(id)!) raise(child, generation.get(id)! + 1)

  const top = people.find(({ id }) => children.has(id) && !parents.has(id))
  const first = top && [
    top.id,
    ...(partners.get(top.id) ?? []),
    ...children.get(top.id)!
  ]
  return { byId, partners, parents, children, generation, first }
}

function toGraph(
  { byId, partners, parents }: Family,
  card: { width: number; height: number }
) {
  const edge = (source: string, target: string, isPartner: boolean) => ({
    id: `${source}${isPartner ? '+' : '>'}${target}`,
    source,
    target,
    directed: !isPartner,
    data: { isPartner }
  })
  return {
    nodes: [...byId.values()].map((person) => ({
      id: person.id,
      label: [person.name, years(person)].filter(Boolean).join(', '),
      data: person,
      attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: card }
    })),
    edges: [
      ...[...parents].flatMap(([id, all]) =>
        all.map((parent) => edge(parent, id, false))
      ),
      ...[...partners].flatMap(([id, all]) =>
        // Every couple is in the list twice.
        all.filter((other) => id < other).map((other) => edge(id, other, true))
      )
    ]
  }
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

function createLook(
  mode: 'light' | 'dark',
  card: { width: number; height: number },
  generation: ReadonlyMap<string, number>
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
        : generations[generation.get(String(node.id))! % generations.length]!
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

const line: CanvasEdgeVisual<Person, Link> = {
  ...createCanvasEdgeStrokeVisual<Person, Link>(8, (context, visual) => {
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

/** Says in words who somebody is. */
function describe(id: string, family: Family, above: number, below: number) {
  const { byId, partners, parents, children } = family
  const person = byId.get(id)!
  const others = partners.get(id)?.map((id) => byId.get(id)!.name)
  const from = parents.get(id)?.map((id) => byId.get(id)!.name)
  const facts = [
    years(person),
    from && `child of ${from.join(' and ')}`,
    others && `partner of ${others.join(' and ')}`,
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
