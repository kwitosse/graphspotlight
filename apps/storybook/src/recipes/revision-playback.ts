import {
  compareGraphSnapshots,
  reconcileGraph,
  type GraphId,
  type Point,
  type RawGraph
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  type InteractionRenderState,
  type StyleTransitionOptions
} from '@graphspotlight/renderer'

export const revisionNames = [
  'Archive writes',
  'Add the cache',
  'Move writes to the ledger',
  'Restore the archive'
] as const

const gateway = {
  id: 'gateway',
  label: 'Gateway',
  position: { x: -152, y: -62 }
}
const worker = { id: 'worker', label: 'Worker', position: { x: 0, y: -62 } }
const ledger = { id: 'ledger', label: 'Ledger', position: { x: 152, y: -62 } }
const archive = { id: 'archive', label: 'Archive', position: { x: 0, y: 76 } }
const cache = { id: 'cache', label: 'Cache', position: { x: 152, y: 76 } }
const queue = { id: 'queue', label: 'Queue', position: { x: -152, y: 76 } }
const dispatch = {
  id: 'dispatch',
  source: 'gateway',
  target: 'worker',
  label: 'dispatch'
}
const writes = {
  id: 'writes',
  source: 'worker',
  target: 'archive',
  label: 'writes'
}
const reads = { id: 'reads', source: 'ledger', target: 'cache', label: 'reads' }
const enqueues = {
  id: 'enqueues',
  source: 'gateway',
  target: 'queue',
  label: 'enqueues'
}
const backup = {
  id: 'backup',
  source: 'worker',
  target: 'archive',
  label: 'backup'
}

const revisions = [
  { nodes: [gateway, worker, ledger, archive], edges: [dispatch, writes] },
  {
    nodes: [gateway, worker, ledger, archive, cache],
    edges: [dispatch, writes, reads]
  },
  {
    nodes: [
      gateway,
      { ...worker, label: 'Write worker' },
      ledger,
      cache,
      queue
    ],
    edges: [dispatch, { ...writes, target: 'ledger' }, reads, enqueues]
  },
  {
    nodes: [
      gateway,
      { ...worker, label: 'Write worker' },
      ledger,
      queue,
      archive
    ],
    edges: [dispatch, { ...writes, target: 'ledger' }, enqueues, backup]
  }
] satisfies readonly RawGraph[]

export function createRevisionPlayback(
  renderer?: CanvasGraphRenderer,
  initialZoom = 1
) {
  const initialCamera = { center: { x: 0, y: 0 }, zoom: initialZoom }
  const engine = createGraphEngine({
    graph: revisions[0],
    ...(renderer ? { renderer } : {}),
    viewport: createViewport(initialCamera),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 19, fill: '#dbe4f0', stroke: '#344760', strokeWidth: 2 },
      edge: { stroke: '#596981', strokeWidth: 2 },
      label: { fill: '#18253b', fontSize: 13 }
    }
  })
  const memory = new Map<string, Point>()
  let index = 0
  let diff = compareGraphSnapshots(engine.snapshot(), engine.snapshot())

  function goTo(next: number) {
    if (!Number.isInteger(next) || !revisions[next] || next === index)
      return null

    const before = engine.snapshot()
    for (const node of before.nodes)
      if (node.position) memory.set(node.key, node.position)

    const revision = revisions[next]
    const incoming: RawGraph = {
      ...revision,
      nodes: revision.nodes.map((node) => ({
        ...node,
        position: memory.get(String(node.id)) ?? node.position
      }))
    }
    const nodes = new Set(incoming.nodes.map((node) => String(node.id)))
    const edges = new Set(incoming.edges?.map((edge) => String(edge.id)))
    const interaction = engine.getInteractionState()
    const keepNode = (id: GraphId | null) =>
      id !== null && nodes.has(String(id))
    const keepEdge = (id: GraphId | null) =>
      id !== null && edges.has(String(id))

    // Retain current intent for survivors. A returning ID only gets a position.
    engine.setInteractionState({
      selectedNodeIds: interaction.selectedNodeIds.filter(keepNode),
      selectedEdgeIds: interaction.selectedEdgeIds.filter(keepEdge),
      focusedNodeId: keepNode(interaction.focusedNodeId)
        ? interaction.focusedNodeId
        : null,
      focusedEdgeId: keepEdge(interaction.focusedEdgeId)
        ? interaction.focusedEdgeId
        : null
    })
    const batch = reconcileGraph(engine.store, incoming, {
      mode: 'replace',
      positions: 'preserve'
    })
    diff = compareGraphSnapshots(before, engine.snapshot())
    index = next
    return { batch, diff }
  }

  function reset() {
    memory.clear()
    engine.setInteractionState({})
    reconcileGraph(engine.store, revisions[0], {
      mode: 'replace',
      positions: 'replace'
    })
    engine.setViewport(initialCamera)
    index = 0
    diff = compareGraphSnapshots(engine.snapshot(), engine.snapshot())
  }

  return {
    engine,
    goTo,
    reset,
    get index() {
      return index
    },
    get diff() {
      return diff
    }
  }
}

const transitionMs = 420
const dwellMs = 1400
const exitInk = '#854b43'

// Mount the recipe into a sized element. Controls can call the returned methods.
export function mountRevisionPlayback(
  host: HTMLElement,
  publish: (state: RevisionPlaybackState) => void
) {
  const win = host.ownerDocument.defaultView!
  const media = win.matchMedia('(prefers-reduced-motion: reduce)')
  const renderer = new CanvasGraphRenderer({
    labels: { showEdgeLabels: true, edgeMinZoom: 0.55 }
  })
  const playback = createRevisionPlayback(
    renderer,
    Math.min(1, host.clientWidth / 420)
  )
  const { engine } = playback
  const svg = host.ownerDocument.createElementNS(
    'http://www.w3.org/2000/svg',
    'svg'
  )
  svg.setAttribute('width', '1')
  svg.setAttribute('height', '1')
  svg.style.overflow = 'visible'
  let timer: number | undefined
  let exit: Animation | undefined
  let reduce = false

  const options: StyleTransitionOptions = {
    enabled: true,
    durationMs: transitionMs,
    channels: ['node.fill', 'edge.stroke']
  }
  renderer.setStyleTransitions(options)
  const layer = renderer.addLayer({
    id: 'revision-exits',
    type: 'html',
    coordinates: 'world',
    mount(root) {
      root.setAttribute('aria-hidden', 'true')
      root.append(svg)
    }
  })

  function report() {
    const { center, zoom } = engine.getViewport()
    const { nodes, edges, version } = engine.snapshot()
    const { selectedNodeIds, selectedEdgeIds, focusedNodeId, focusedEdgeId } =
      engine.getInteractionState()
    publish({
      index: playback.index,
      diff: playback.diff,
      playing: timer !== undefined,
      reducedMotion: reduce || media.matches,
      systemReducedMotion: media.matches,
      camera: { center, zoom },
      version,
      nodes: nodes.map(({ id, position }) => ({ id, position })),
      edges: edges.map(({ id, source, target }) => ({ id, source, target })),
      selection: {
        selectedNodeIds,
        selectedEdgeIds,
        focusedNodeId,
        focusedEdgeId
      }
    })
  }

  function select(kind: 'node' | 'edge', id: GraphId) {
    const isNode = kind === 'node'
    if (!(isNode ? engine.store.getNode(id) : engine.store.getEdge(id))) return
    engine.setInteractionState({
      selectedNodeIds: isNode ? [id] : [],
      selectedEdgeIds: isNode ? [] : [id],
      focusedNodeId: isNode ? id : null,
      focusedEdgeId: isNode ? null : id
    })
    report()
  }

  engine.mount(host)
  const input = attachGraphInput(host, engine, renderer, {
    onSelectionChange({ selectedNodeIds, selectedEdgeIds }) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds,
        selectedEdgeIds,
        focusedNodeId: selectedNodeIds.at(-1) ?? null,
        focusedEdgeId: selectedEdgeIds.at(-1) ?? null
      })
      report()
    },
    onDrag: report,
    onViewportChange: report
  })

  function clearExit() {
    if (exit) {
      exit.onfinish = null
      exit.cancel()
      exit = undefined
    }
    svg.replaceChildren()
  }

  function stopMotion() {
    clearExit()
    renderer.finishCurrentStyleTransitions()
  }

  function drawExits(before: ReturnType<typeof engine.snapshot>) {
    const { nodeIds, edgeIds } = playback.diff
    if (!nodeIds.removed.length && !edgeIds.removed.length) return
    const positions = new Map(
      before.nodes.map((node) => [node.key, node.position])
    )

    function mark(
      tag: 'line' | 'circle' | 'text',
      attributes: Record<string, number | string>
    ) {
      const element = host.ownerDocument.createElementNS(svg.namespaceURI, tag)
      for (const [name, value] of Object.entries(attributes))
        element.setAttribute(name, String(value))
      svg.append(element)
      return element
    }

    for (const edge of before.edges) {
      const from = positions.get(edge.sourceKey)
      const to = positions.get(edge.targetKey)
      if (edgeIds.removed.includes(edge.id) && from && to)
        mark('line', {
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          stroke: exitInk,
          'data-record-id': edge.id,
          'stroke-width': 3,
          'stroke-dasharray': '5 5'
        })
    }
    for (const id of nodeIds.removed) {
      const point = positions.get(String(id))
      if (!point) continue
      mark('circle', {
        cx: point.x,
        cy: point.y,
        r: 19,
        'data-record-id': id,
        fill: '#fff7ed',
        stroke: exitInk,
        'stroke-width': 2,
        'stroke-dasharray': '4 4'
      })
      mark('text', {
        x: point.x,
        y: point.y,
        fill: exitInk,
        'font-size': 22,
        'text-anchor': 'middle',
        'dominant-baseline': 'central'
      }).textContent = '−'
    }
    exit = svg.animate([{ opacity: 1 }, { opacity: 0 }], transitionMs)
    exit.onfinish = clearExit
  }

  function apply(next: number) {
    if (next === playback.index || !revisionNames[next]) return
    input.controller.cancelGesture('revision-changed')
    const before = engine.snapshot()
    stopMotion()
    playback.goTo(next)

    // Seed the new topology with neutral paint. The renderer can then animate
    // only the current additions and edits. The exit layer only draws old records.
    engine.setStyleRules({})
    engine.render()
    renderer.finishCurrentStyleTransitions()
    const { nodeIds, edgeIds } = playback.diff
    engine.setStyleRules({
      nodes: [
        {
          id: 'added-nodes',
          when: (node) => nodeIds.added.includes(node.id),
          appearance: { node: { shape: 'square', fill: '#a9dfce' } }
        },
        {
          id: 'changed-nodes',
          when: (node) => nodeIds.changed.includes(node.id),
          appearance: { node: { shape: 'diamond', fill: '#f8d6a2' } }
        }
      ],
      edges: [
        {
          id: 'added-edges',
          when: (edge) => edgeIds.added.includes(edge.id),
          appearance: { edge: { stroke: '#006c59', strokeDash: [5, 4] } }
        },
        {
          id: 'changed-edges',
          when: (edge) => edgeIds.changed.includes(edge.id),
          appearance: { edge: { stroke: '#995018', strokeWidth: 3 } }
        }
      ]
    })
    if (!reduce && !media.matches) drawExits(before)
  }

  function stop() {
    win.clearTimeout(timer)
    timer = undefined
  }

  function pause() {
    stop()
    stopMotion()
    report()
  }

  function scheduleNext() {
    if (playback.index >= revisions.length - 1) return
    timer = win.setTimeout(() => {
      timer = undefined
      apply(playback.index + 1)
      scheduleNext()
      report()
    }, dwellMs)
  }

  function play() {
    if (timer !== undefined) return
    scheduleNext()
    report()
  }

  function updateMotion() {
    stopMotion()
    renderer.setStyleTransitions({
      ...options,
      motion: reduce || media.matches ? 'static' : 'auto'
    })
    report()
  }

  media.addEventListener('change', updateMotion)
  report()
  return {
    play,
    pause,
    select,
    goTo(next: number) {
      stop()
      apply(next)
      report()
    },
    reset() {
      stop()
      stopMotion()
      input.controller.cancelGesture('reset')
      playback.reset()
      engine.setStyleRules({})
      engine.render()
      renderer.finishCurrentStyleTransitions()
      report()
    },
    setReducedMotion(value: boolean) {
      reduce = value
      updateMotion()
    },
    destroy() {
      stop()
      clearExit()
      media.removeEventListener('change', updateMotion)
      input()
      layer.dispose()
      engine.destroy()
    }
  }
}

export interface RevisionPlaybackState {
  readonly index: number
  readonly diff: ReturnType<typeof compareGraphSnapshots>
  readonly playing: boolean
  readonly reducedMotion: boolean
  readonly systemReducedMotion: boolean
  readonly camera: { center: Point; zoom: number }
  readonly version: number
  readonly nodes: readonly { id: GraphId; position: Point | null }[]
  readonly edges: readonly { id: GraphId; source: GraphId; target: GraphId }[]
  readonly selection: Pick<
    InteractionRenderState,
    'selectedNodeIds' | 'selectedEdgeIds' | 'focusedNodeId' | 'focusedEdgeId'
  >
}
