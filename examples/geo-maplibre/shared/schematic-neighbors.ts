import type { GraphEdge, GraphId, GraphNode, Point } from '@graphspotlight/core'
import type { GraphEngine, GraphViewSnapshot } from '@graphspotlight/engine'
import { IncrementalLayout } from '@graphspotlight/layouts'
import type { MapLibreAdapter } from '@graphspotlight/adapter-maplibre/maplibre'
import type { GeoAnchorOutcome } from '@graphspotlight/adapter-maplibre'

const width = 134
const height = 42
const maxCards = 12
const cardClearance = { top: 6, right: 6, bottom: 6, left: 6 }
const markerClearance = { top: 26, right: 44, bottom: 54, left: 44 }
const alternativeOffsets: readonly Point[] = [
  { x: 111, y: -10 },
  { x: -111, y: -10 },
  { x: 0, y: -76 },
  { x: 0, y: 90 },
  { x: 96, y: -75 },
  { x: -96, y: -75 },
  { x: 96, y: 86 },
  { x: -96, y: 86 }
]

interface Candidate<N> {
  readonly node: GraphNode<N>
  readonly anchor: GraphNode<N>
  readonly relationship: GraphEdge
}
interface Card<N> extends Candidate<N> {
  readonly offset: Point
}
interface LayoutPlan<N> {
  readonly cards: readonly Card<N>[]
  readonly omitted: number
}

const cardKey = <N>(item: Candidate<N>) =>
  JSON.stringify([item.anchor.key, item.node.key])
const viewKey = (view: GraphViewSnapshot) =>
  JSON.stringify([view.sourceVersion, view.view?.id, view.view?.version])

function sourceNeighbors<N>(
  view: GraphViewSnapshot<N>,
  anchors: readonly GeoAnchorOutcome[]
) {
  const outcomes = new Map(anchors.map((anchor) => [anchor.key, anchor]))
  const nodes = new Map(view.nodes.map((node) => [node.key, node]))
  const originals = new Set(
    view.provenance.edges
      .filter((edge) => edge.kind === 'source')
      .map((edge) => edge.visibleKey)
  )
  const edges = view.edges.filter((edge) => originals.has(edge.key))
  edges.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  const candidates = new Map<string, Candidate<N>>()
  for (const relationship of edges) {
    for (const [anchorKey, nodeKey] of [
      [relationship.sourceKey, relationship.targetKey],
      [relationship.targetKey, relationship.sourceKey]
    ]) {
      if (
        outcomes.get(anchorKey)?.status !== 'valid' ||
        outcomes.get(nodeKey)?.status !== 'missing' ||
        candidates.has(nodeKey)
      )
        continue
      candidates.set(nodeKey, {
        node: nodes.get(nodeKey)!,
        anchor: nodes.get(anchorKey)!,
        relationship
      })
    }
  }
  return { edges, candidates: [...candidates.values()] }
}

async function arrange<N>(
  view: GraphViewSnapshot<N>,
  anchors: readonly GeoAnchorOutcome[],
  retained: ReadonlyMap<string, Point>,
  signal: AbortSignal
): Promise<LayoutPlan<N>> {
  const { edges, candidates } = sourceNeighbors(view, anchors)
  const groups = new Map<string, Candidate<N>[]>()
  for (const candidate of candidates.slice(0, maxCards)) {
    const members = groups.get(candidate.anchor.key) ?? []
    members.push(candidate)
    groups.set(candidate.anchor.key, members)
  }
  const cards: Card<N>[] = []
  for (const members of groups.values()) {
    const [first] = members
    const fixed = { ...first.anchor, position: { x: 0, y: 0 } }
    const local = members.map((item) => ({
      ...item.node,
      position: retained.get(cardKey(item)) ?? null
    }))
    const localKeys = new Set([fixed.key, ...local.map((node) => node.key)])
    const layout = new IncrementalLayout<N>({
      iterations: 18,
      linkDistance: 118,
      fixedNodeKeys: [
        fixed.key,
        ...local
          .filter((node) => node.position !== null)
          .map((node) => node.key)
      ],
      movableNodeKeys: local
        .filter((node) => node.position === null)
        .map((node) => node.key)
    })
    try {
      const packed = await layout.run(
        {
          version: view.version,
          nodes: [fixed, ...local],
          edges: edges.filter(
            (edge) =>
              localKeys.has(edge.sourceKey) && localKeys.has(edge.targetKey)
          ),
          bounds: null
        },
        {
          signal,
          geometry: {
            units: 'world',
            provenance: {
              graphVersion: view.version,
              styleRevision: 0,
              metricsRevision: 0
            },
            nodes: [fixed, ...local].map(({ id, key }) => ({
              id,
              key,
              size:
                key === fixed.key
                  ? { width: 46, height: 54 }
                  : { width, height },
              padding: cardClearance
            })),
            labels: []
          }
        }
      )
      const offsets = new Map(
        packed.positions.map((item) => [item.key, item.position])
      )
      for (const member of members) {
        // IncrementalLayout only returns positions for movable nodes.
        const offset =
          offsets.get(member.node.key) ?? retained.get(cardKey(member))
        if (offset) cards.push({ ...member, offset })
      }
    } finally {
      layout.dispose()
    }
  }
  return { cards, omitted: candidates.length - cards.length }
}

interface Box {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

const overlap = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
const within = (box: Box, frame: Box) =>
  box.left >= frame.left &&
  box.right <= frame.right &&
  box.top >= frame.top &&
  box.bottom <= frame.bottom

function choosePosition(
  anchor: Point,
  offset: Point,
  frame: Box,
  obstructions: Box[]
) {
  for (const delta of [offset, ...alternativeOffsets]) {
    if (Math.hypot(delta.x, delta.y) > 190) continue
    const center = { x: anchor.x + delta.x, y: anchor.y + delta.y }
    const box = {
      left: center.x - width / 2 - cardClearance.left,
      right: center.x + width / 2 + cardClearance.right,
      top: center.y - height / 2 - cardClearance.top,
      bottom: center.y + height / 2 + cardClearance.bottom
    }
    if (!within(box, frame) || obstructions.some((item) => overlap(item, box)))
      continue
    obstructions.push(box)
    return center
  }
  return undefined
}

export function mountSchematicNeighbors<N>(
  root: HTMLElement,
  note: HTMLElement,
  engine: GraphEngine<N>,
  geo: MapLibreAdapter<N>,
  activate: (nodeId: GraphId) => void
) {
  const lifetime = new AbortController()
  const pictures = new Map<
    string,
    { button: HTMLButtonElement; line: HTMLElement; id: GraphId }
  >()
  const retained = new Map<string, Point>()
  const introduction =
    'Map pins mark geographic locations. Dashed connectors lead to schematic neighbors with no supplied location.'
  let knownView: string | null = null
  let pending: AbortController | null = null
  let lastPlan: LayoutPlan<N> | null = null
  let unavailable = false
  let active = false
  function stopLayout() {
    pending?.abort()
    pending = null
    knownView = null
    lastPlan = null
    unavailable = false
  }
  function removePicture(key: string) {
    const picture = pictures.get(key)
    if (!picture) return
    picture.line.remove()
    picture.button.remove()
    pictures.delete(key)
  }
  function update(enabled: boolean) {
    if (lifetime.signal.aborted) return
    active = enabled
    const state = geo.getState()
    if (!enabled) {
      root.hidden = true
      if (knownView) stopLayout()
      note.textContent = introduction
      return
    }
    if (state.status !== 'ready' || !state.revision || !state.anchors) {
      root.hidden = true
      return
    }
    const view = engine.viewSnapshot()
    const revision = viewKey(view)
    if (revision !== knownView) {
      stopLayout()
      knownView = revision
      const run = new AbortController()
      pending = run
      note.textContent = `${introduction} Positioning local neighbors…`
      void arrange(view, state.anchors.nodes, retained, run.signal).then(
        (plan) => {
          if (run.signal.aborted) return
          pending = null
          if (viewKey(engine.viewSnapshot()) !== revision) {
            update(active)
            return
          }
          lastPlan = plan
          for (const item of plan.cards) {
            const key = cardKey(item)
            retained.delete(key)
            retained.set(key, item.offset)
          }
          while (retained.size > maxCards * 4)
            retained.delete(retained.keys().next().value!)
          update(active)
        },
        () => {
          if (run.signal.aborted) return
          pending = null
          unavailable = true
          update(active)
        }
      )
    }
    if (!lastPlan) {
      root.hidden = true
      if (unavailable)
        note.textContent = `${introduction} Local layout is unavailable. Use source search.`
      return
    }
    const frame = {
      left: 0,
      right: state.revision.width,
      top: 0,
      bottom: state.revision.height
    }
    const visibleKeys = new Set(view.nodes.map((node) => node.key))
    const clusters = new Set(
      state.clusters.flatMap((cluster) => cluster.memberKeys)
    )
    const anchors = new Map<string, Point>()
    const obstructions: Box[] = []
    for (const anchor of state.anchors.nodes) {
      if (anchor.status !== 'valid' || !visibleKeys.has(anchor.key)) continue
      const point = geo.projectGeo({
        longitude: anchor.longitude,
        latitude: anchor.latitude
      })
      anchors.set(anchor.key, point)
      obstructions.push({
        left: point.x - markerClearance.left,
        right: point.x + markerClearance.right,
        top: point.y - markerClearance.top,
        bottom: point.y + markerClearance.bottom
      })
    }
    const visible = new Set<string>()
    let locallyHidden = 0
    for (const item of lastPlan.cards) {
      const point = anchors.get(item.anchor.key)
      if (!point) continue
      if (
        !within(
          { left: point.x, top: point.y, right: point.x, bottom: point.y },
          frame
        )
      )
        continue
      const center = clusters.has(item.anchor.key)
        ? undefined
        : choosePosition(point, item.offset, frame, obstructions)
      if (!center) {
        locallyHidden++
        continue
      }
      const key = cardKey(item)
      let picture = pictures.get(key)
      if (!picture) {
        const button = root.ownerDocument.createElement('button')
        button.type = 'button'
        button.className = 'schematic-card'
        button.dataset.schematicNode = item.node.key
        button.dataset.anchor = item.anchor.key
        const line = root.ownerDocument.createElement('span')
        line.className = 'schematic-connector'
        line.setAttribute('aria-hidden', 'true')
        line.dataset.anchor = item.anchor.key
        root.append(line, button)
        picture = { button, line, id: item.node.id }
        pictures.set(key, picture)
      }
      const label = item.node.label ?? String(item.node.id)
      picture.id = item.node.id
      picture.button.dataset.relationship = String(item.relationship.id)
      picture.button.textContent = label
      picture.button.setAttribute(
        'aria-label',
        `Inspect schematic neighbor ${label}`
      )
      picture.button.style.left = `${center.x}px`
      picture.button.style.top = `${center.y}px`
      picture.line.style.left = `${point.x}px`
      picture.line.style.top = `${point.y}px`
      picture.line.style.width = `${Math.hypot(center.x - point.x, center.y - point.y)}px`
      picture.line.style.transform = `rotate(${Math.atan2(center.y - point.y, center.x - point.x)}rad)`
      visible.add(key)
    }
    for (const key of pictures.keys()) if (!visible.has(key)) removePicture(key)
    root.hidden = visible.size === 0
    const hidden = lastPlan.omitted + locallyHidden
    note.textContent =
      hidden === 0
        ? introduction
        : `${introduction} ${hidden} local neighbors need more room or an expanded anchor. All are available in source search.`
  }
  root.addEventListener(
    'click',
    (event) => {
      for (const picture of pictures.values()) {
        if (!picture.button.contains(event.target as Node)) continue
        activate(picture.id)
        return
      }
    },
    { signal: lifetime.signal }
  )
  return {
    update,
    clear() {
      stopLayout()
      retained.clear()
      for (const key of pictures.keys()) removePicture(key)
      root.hidden = true
    },
    dispose() {
      lifetime.abort()
      this.clear()
    }
  }
}
