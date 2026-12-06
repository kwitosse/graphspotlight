import { useEffect, useRef, useState } from 'react'
import {
  createGraphStore,
  GRAPHORA_NODE_SIZE_ATTRIBUTE
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual,
  worldToScreen,
  type CanvasEdgeVisual,
  type GraphSvgPathCommand,
  type ViewportState
} from '@graphspotlight/renderer'

type FlowNode = {
  id: string
  label: string
  stage: 0 | 1 | 2
  order: number
}

type FlowLink = {
  id: string
  source: string
  target: string
  weight: number
  capacity: number
}

type Band = FlowLink & {
  x0: number
  x1: number
  y0: number
  y1: number
  width: number
}

const unitsPerWeight = 9
const bodyWidth = 16
const worldWidth = 510
const worldHeight = 220

function isFlowId(value: unknown) {
  return typeof value === 'string' && value.length > 0
}

export function planFlowBands(
  nodes: readonly FlowNode[],
  links: readonly FlowLink[]
) {
  if (nodes.length > 12 || links.length > 24)
    throw new RangeError('The pilot accepts up to 12 nodes and 24 links.')

  if (
    nodes.some(({ id }) => !isFlowId(id)) ||
    links.some(
      ({ id, source, target }) =>
        !isFlowId(id) || !isFlowId(source) || !isFlowId(target)
    )
  )
    throw new RangeError(
      'Node IDs, link IDs and endpoints must be non-empty strings.'
    )

  const order = (a: FlowNode, b: FlowNode) =>
    a.stage - b.stage || a.order - b.order
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const slots = new Set(nodes.map(({ stage, order }) => stage + ':' + order))
  if (
    slots.size !== nodes.length ||
    byId.size !== nodes.length ||
    nodes.some(
      ({ stage, order }) =>
        ![0, 1, 2].includes(stage) || !Number.isSafeInteger(order) || order < 0
    )
  )
    throw new RangeError('Use a distinct ID and ordered slot for every node.')
  if (new Set(links.map(({ id }) => id)).size !== links.length)
    throw new RangeError('Link IDs must be distinct.')

  for (const link of links) {
    const { source, target, weight, capacity } = link
    const from = byId.get(source)
    const to = byId.get(target)
    if (!from || !to || to.stage !== from.stage + 1)
      throw new RangeError(
        'Every directed link needs known endpoints in adjacent stages.'
      )
    if (
      !Number.isSafeInteger(weight) ||
      weight < 0 ||
      weight > 16 ||
      !Number.isSafeInteger(capacity) ||
      capacity < 1 ||
      capacity > 32 ||
      weight > capacity
    )
      throw new RangeError('Use whole flow units within capacity.')
  }

  const incoming = new Map(nodes.map(({ id }) => [id, [] as FlowLink[]]))
  const outgoing = new Map(nodes.map(({ id }) => [id, [] as FlowLink[]]))
  for (const link of links) {
    outgoing.get(link.source)!.push(link)
    incoming.get(link.target)!.push(link)
  }

  const sum = (edges: readonly FlowLink[]) =>
    edges.reduce((n, { weight }) => n + weight, 0)
  const sortedNodes = [...nodes].sort(order)
  const rows = sortedNodes.map((node) => {
    const sent = sum(outgoing.get(node.id)!)
    const received = sum(incoming.get(node.id)!)
    if (node.stage === 1 && sent !== received)
      throw new RangeError(
        'Inflows and outflows must balance at ' + node.label + '.'
      )
    return { ...node, flow: Math.max(sent, received) }
  })

  const placed = [0, 1, 2].flatMap((stage) => {
    const column = rows.filter((node) => node.stage === stage)
    if (column.length > 4 || column.reduce((n, node) => n + node.flow, 0) > 16)
      throw new RangeError(
        'Every stage is limited to four nodes and 16 flow units.'
      )
    const heights = column.map(({ flow }) => Math.max(3, unitsPerWeight * flow))
    const gap = 18
    let top =
      (worldHeight -
        heights.reduce((a, b) => a + b, 0) -
        gap * Math.max(0, heights.length - 1)) /
      2
    return column.map((node, index) => {
      const height = heights[index]
      const body = { ...node, x: 75 + stage * 180, y: top + height / 2, height }
      top += height + gap
      return body
    })
  })

  const placements = new Map(placed.map((node) => [node.id, node]))
  const byPeer = (a: FlowLink, b: FlowLink, end: 'source' | 'target') =>
    order(byId.get(a[end])!, byId.get(b[end])!) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const targetCenters = new Map<string, number>()
  for (const node of placed) {
    let y = node.y - node.height / 2
    for (const link of incoming
      .get(node.id)!
      .sort((a, b) => byPeer(a, b, 'source'))) {
      const width = link.weight * unitsPerWeight
      targetCenters.set(link.id, y + width / 2)
      y += width
    }
  }
  const bands: Band[] = placed.flatMap((node) => {
    let y = node.y - node.height / 2
    return outgoing
      .get(node.id)!
      .sort((a, b) => byPeer(a, b, 'target'))
      .map((link) => {
        const width = link.weight * unitsPerWeight
        const band = {
          ...link,
          width,
          x0: node.x + bodyWidth / 2,
          x1: placements.get(link.target)!.x - bodyWidth / 2,
          y0: y + width / 2,
          y1: targetCenters.get(link.id)!
        }
        y += width
        return band
      })
  })
  return {
    nodes: placed,
    bands,
    total: rows
      .filter(({ stage }) => stage === 0)
      .reduce((n, node) => n + node.flow, 0)
  }
}

const fixtureNodes = [
  { id: 'supply', label: 'Supply', stage: 0, order: 0 },
  { id: 'reuse', label: 'Reuse', stage: 0, order: 1 },
  { id: 'mixer', label: 'Mixer', stage: 1, order: 0 },
  { id: 'process', label: 'Process', stage: 2, order: 0 },
  { id: 'reserve', label: 'Reserve', stage: 2, order: 1 },
  { id: 'bypass', label: 'Bypass', stage: 2, order: 2 }
] satisfies FlowNode[]

const fixtureLinks = [
  {
    id: 'supply-mixer',
    source: 'supply',
    target: 'mixer',
    weight: 5,
    capacity: 10
  },
  {
    id: 'reuse-mixer',
    source: 'reuse',
    target: 'mixer',
    weight: 3,
    capacity: 6
  },
  {
    id: 'mixer-process',
    source: 'mixer',
    target: 'process',
    weight: 6,
    capacity: 8
  },
  {
    id: 'mixer-reserve',
    source: 'mixer',
    target: 'reserve',
    weight: 2,
    capacity: 4
  },
  {
    id: 'mixer-bypass',
    source: 'mixer',
    target: 'bypass',
    weight: 0,
    capacity: 2
  }
] satisfies FlowLink[]

const fixture = planFlowBands(fixtureNodes, fixtureLinks)
const nodeNames = new Map(fixtureNodes.map(({ id, label }) => [id, label]))
const titleFor = ({ source, target }: FlowLink) =>
  nodeNames.get(source) + ' to ' + nodeNames.get(target)
const normalColor = '#146d70'
const selectedColor = '#943918'

const zeroVisual: CanvasEdgeVisual<unknown, Band> = {
  bounds: () => ({ minX: 0, minY: 0, maxX: 1, maxY: 1 }),
  draw: () => undefined,
  hitTest: () => false,
  svg: () => []
}

function bandVisual(band: Band, viewport: ViewportState, selected: boolean) {
  if (band.width === 0) return { ...zeroVisual, simplified: zeroVisual }
  const a = worldToScreen(viewport, { x: band.x0, y: band.y0 })
  const b = worldToScreen(viewport, { x: band.x1, y: band.y1 })
  const dx = b.x - a.x
  const x1 = a.x + dx / 3
  const x2 = b.x - dx / 3
  const half = (band.width * viewport.zoom) / 2
  const fill = selected ? selectedColor : normalColor
  const commands: readonly GraphSvgPathCommand[] = [
    ['M', a.x, a.y - half],
    ['C', x1, a.y - half, x2, b.y - half, b.x, b.y - half],
    ['L', b.x, b.y + half],
    ['C', x2, b.y + half, x1, a.y + half, a.x, a.y + half],
    ['Z']
  ]
  const visual: CanvasEdgeVisual<unknown, Band> = {
    bounds: () => ({
      minX: a.x,
      maxX: b.x,
      minY: Math.min(a.y, b.y) - half,
      maxY: Math.max(a.y, b.y) + half
    }),
    draw(context) {
      context.fillStyle = fill
      context.fill(
        new Path2D(commands.map((command) => command.join(' ')).join(' '))
      )
    },
    svg: () => [{ type: 'path', commands, fill }],
    hitTest(point) {
      const t = (point.x - a.x) / dx
      if (t < 0 || t > 1) return false
      // Cubic control x coordinates make t linear in x; both sides use
      // the same curve with a constant vertical separation.
      const center = a.y + (b.y - a.y) * t * t * (3 - 2 * t)
      const distance = Math.abs(point.y - center)
      return distance <= half ? distance : false
    }
  }
  return { ...visual, simplified: visual }
}

function mountComparison(
  pipeHost: HTMLElement,
  bandHost: HTMLElement,
  onSelection: (id: string | null) => void
) {
  const store = createGraphStore<unknown, Band>({
    nodes: fixture.nodes.map(({ id, label, x, y, height }) => ({
      id,
      label,
      position: { x, y },
      attributes: {
        [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: bodyWidth, height }
      }
    })),
    edges: fixture.bands.map((band) => ({
      id: band.id,
      source: band.source,
      target: band.target,
      data: band,
      directed: true
    }))
  })
  const signal = new AbortController()
  const pipe = (active: boolean) =>
    createWaterpipeEdgeVisual<unknown, Band>({
      utilization: (edge) => (100 * edge.data!.weight) / edge.data!.capacity,
      width: 25,
      widthUnit: 'world',
      trackColor: active ? '#613222' : '#d5e2e8',
      fillColor: active ? selectedColor : normalColor
    })
  const normalPipe = pipe(false)
  const activePipe = pipe(true)
  const scenes = [pipeHost, bandHost].map((host, index) => {
    const renderer = new CanvasGraphRenderer<unknown, Band>({
      labels: { mode: 'all' },
      visuals: {
        edge: (edge, snapshot) => {
          const selected = snapshot.interaction.selectedEdgeIds.includes(
            edge.id
          )
          return index === 0
            ? (selected ? activePipe : normalPipe)(edge, snapshot)
            : bandVisual(edge.data!, snapshot.viewport, selected)
        }
      }
    })
    const engine = createGraphEngine({
      store,
      renderer,
      resizeObserverFactory: null,
      theme: {
        backgroundColor: '#f4f8fa',
        node: {
          shape: 'square',
          fill: '#223f58',
          stroke: '#223f58',
          strokeWidth: 0
        },
        label: { fill: '#142e46', fontSize: 13 }
      }
    })
    engine.mount(host)
    function resize() {
      const width = host.clientWidth
      const height = host.clientHeight
      if (!width || !height) return
      engine.resize({ width, height })
      engine.setViewport({
        center: { x: worldWidth / 2, y: worldHeight / 2 },
        zoom: Math.min(width / worldWidth, height / worldHeight)
      })
      engine.render()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    return { host, engine, renderer, observer }
  })
  let selected: string | null = null
  function select(id: string) {
    selected = selected === id ? null : id
    for (const { engine } of scenes) {
      engine.setInteractionState({
        selectedEdgeIds: selected === null ? [] : [selected]
      })
      engine.render()
    }
    onSelection(selected)
  }
  for (const { host, renderer } of scenes) {
    host.addEventListener(
      'click',
      (event) => {
        const box = host.getBoundingClientRect()
        const hit = renderer.pick({
          x: event.clientX - box.left,
          y: event.clientY - box.top
        })
        if (hit?.type === 'edge') select(String(hit.edgeId))
      },
      { signal: signal.signal }
    )
  }
  return {
    select,
    download(index: number, kind: 'svg' | 'png') {
      const { renderer } = scenes[index]
      const options = { scope: 'viewport' } as const
      const image =
        kind === 'svg'
          ? renderer.exportSvg(options)
          : renderer.exportImage({ ...options, pixelRatio: 1 })
      const link = document.createElement('a')
      link.href = image.dataUrl
      link.download = (index === 0 ? 'waterpipe' : 'flow-bands') + '.' + kind
      link.click()
    },
    destroy() {
      signal.abort()
      for (const { engine, observer } of scenes) {
        observer.disconnect()
        engine.destroy()
      }
    }
  }
}

export function FlowBandComparison() {
  const pipe = useRef<HTMLDivElement>(null)
  const bands = useRef<HTMLDivElement>(null)
  const controller = useRef<ReturnType<typeof mountComparison> | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  useEffect(() => {
    const mounted = mountComparison(pipe.current!, bands.current!, setChosen)
    controller.current = mounted
    return () => {
      controller.current = null
      mounted.destroy()
    }
  }, [])

  const selected = fixture.bands.find(({ id }) => id === chosen)
  return (
    <section aria-label="Flow comparison">
      <h1>Compare Waterpipe and flow bands</h1>
      <p>
        Eight litres per minute enter Mixer and eight leave. The two charts show
        the same directed links.
      </p>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(100%, 22rem), 1fr))',
          gap: '1rem'
        }}
      >
        {[
          {
            label: 'Waterpipe',
            help: 'Fill shows the percentage of each pipe’s capacity.',
            ref: pipe
          },
          {
            label: 'Flow bands',
            help: 'Vertical thickness shows litres per minute. Zero flow has no band.',
            ref: bands
          }
        ].map(({ label, help, ref }, index) => (
          <section key={label} aria-label={label}>
            <h2>{label}</h2>
            <p>{help}</p>
            <div
              ref={ref}
              role="img"
              aria-label={label + ' view of the flows listed below'}
              style={{
                position: 'relative',
                height: 192,
                background: '#f4f8fa'
              }}
            />
            <div
              style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}
            >
              <button
                type="button"
                onClick={() => controller.current?.download(index, 'svg')}
                aria-label={'Download ' + label + ' SVG'}
              >
                SVG
              </button>
              <button
                type="button"
                onClick={() => controller.current?.download(index, 'png')}
                aria-label={'Download ' + label + ' PNG'}
              >
                PNG
              </button>
            </div>
          </section>
        ))}
      </div>
      <p role="status">
        {selected
          ? titleFor(selected) +
            ' · ' +
            selected.weight +
            ' of ' +
            selected.capacity +
            ' L/min · ' +
            (100 * selected.weight) / selected.capacity +
            '% of capacity.'
          : 'Choose a link on either chart or in the table.'}
      </p>
      <table style={{ width: '100%', fontVariantNumeric: 'tabular-nums' }}>
        <caption>Original flows and capacities in L/min</caption>
        <thead>
          <tr>
            <th scope="col">Link</th>
            <th scope="col">Flow</th>
            <th scope="col">Capacity</th>
          </tr>
        </thead>
        <tbody>
          {fixture.bands.map((band) => (
            <tr key={band.id}>
              <th scope="row">
                <button
                  type="button"
                  aria-pressed={band.id === chosen}
                  onClick={() => controller.current?.select(band.id)}
                >
                  {titleFor(band)}
                </button>
              </th>
              <td>{band.weight}</td>
              <td>{band.capacity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Positive flows highlight in both views and their exports. The table also
        gives the value and selection for the zero flow.
      </p>
    </section>
  )
}
