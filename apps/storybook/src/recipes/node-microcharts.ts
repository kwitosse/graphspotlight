import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type CanvasNodeVisual,
  type GraphSvgPrimitive
} from '@graphspotlight/renderer'

export type ChartMode = 'ring' | 'bars'

const colors = ['#075985', '#9a3412', '#166534', '#5b21b6'] as const
const ink = '#334155'
const track = '#e2e8f0'
const tau = 2 * Math.PI
const top = -Math.PI / 2

export const workloads = [
  'Interactive',
  'Batch',
  'Checks',
  'Search',
  'Backup',
  'Import',
  'Sync',
  'Reports',
  'Index',
  'Cleanup',
  'Audit',
  'Retry'
] as const

const services = [
  { id: 'gateway', label: 'Gateway', values: [12, 8, 4], x: -40, y: -104 },
  { id: 'idle', label: 'Idle', values: [0, 0, 0], x: 40, y: -36 },
  { id: 'partial', label: 'Partial', values: [5, null, 3], x: -40, y: 36 },
  {
    id: 'worker',
    label: 'Worker',
    values: [12, 9, 6, 3, 3, 2, 2, 2, 1, 1, 1, 1],
    x: 40,
    y: 104
  }
] as const

export function prepareDistribution(
  values: readonly (number | null | undefined)[]
) {
  const counts = Array.from(values, (value) => value ?? null)
  const missing = {
    state: 'missing',
    total: null,
    values: counts,
    shares: []
  } as const
  if (
    !counts.every(
      (value): value is number =>
        value !== null && Number.isFinite(value) && value >= 0
    )
  )
    return missing

  const total = counts.reduce((sum, value) => sum + value, 0)
  if (!Number.isFinite(total)) return missing
  if (total === 0)
    return { state: 'zero', total, values: counts, shares: [] } as const

  const groups = counts.slice(0, 3)
  if (counts.length > 3)
    groups.push(counts.slice(3).reduce((sum, value) => sum + value, 0))

  return {
    state: 'ready',
    total,
    values: counts,
    shares: groups.map((value) => value / total)
  } as const
}

export const microchartServices = services.map((service) => ({
  ...service,
  distribution: prepareDistribution(service.values)
}))

export const microchartLegend = [...workloads.slice(0, 3), 'Other'].map(
  (label, index) => ({ label, color: colors[index] })
)

type Distribution = ReturnType<typeof prepareDistribution>
type Rect = Extract<GraphSvgPrimitive, { type: 'rect' }>
type Circle = Extract<GraphSvgPrimitive, { type: 'circle' }>
type Text = Extract<GraphSvgPrimitive, { type: 'text' }>
type Arc = { type: 'arc'; start: number; end: number; stroke: string }
type Mark = Rect | Circle | Text | Arc

function chartTrack(mode: ChartMode): Rect | Circle {
  return mode === 'ring'
    ? { type: 'circle', cx: 0, cy: 0, r: 17, stroke: track, strokeWidth: 8 }
    : { type: 'rect', x: -27, y: -17, width: 54, height: 34, fill: track }
}

export function chartMarks(
  mode: ChartMode,
  distribution: Distribution
): Mark[] {
  if (distribution.state !== 'ready')
    return [
      chartTrack(mode),
      {
        type: 'text',
        x: 0,
        y: 5,
        text: distribution.state === 'zero' ? '0' : '?',
        fill: ink,
        fontSize: 16,
        fontFamily: 'sans-serif',
        textAnchor: 'middle'
      }
    ]

  if (mode === 'bars') {
    const step = 54 / distribution.shares.length
    return distribution.shares.flatMap((share, index) => {
      const x = -27 + step * index
      const slot: Rect = {
        type: 'rect',
        x,
        y: -17,
        width: step - 2,
        height: 34,
        fill: track
      }
      const height = 34 * share
      return share > 0
        ? [slot, { ...slot, y: 17 - height, height, fill: colors[index] }]
        : [slot]
    })
  }

  const marks: Mark[] = [chartTrack(mode)]
  let start = top
  distribution.shares.forEach((share, index) => {
    if (share <= 0) return
    if (share === 1) {
      marks.push({
        type: 'circle',
        cx: 0,
        cy: 0,
        r: 17,
        stroke: colors[index],
        strokeWidth: 8
      })
      return
    }
    const span = tau * share
    const gap = Math.min(0.055, span / 4)
    marks.push({
      type: 'arc',
      start: start + gap,
      end: start + span - gap,
      stroke: colors[index]
    })
    start += span
  })
  return marks
}

function paint(context: CanvasRenderingContext2D, marks: readonly Mark[]) {
  for (const mark of marks) {
    switch (mark.type) {
      case 'rect':
        context.fillStyle = mark.fill!
        context.fillRect(mark.x, mark.y, mark.width, mark.height)
        break
      case 'text':
        context.fillStyle = mark.fill!
        context.font = mark.fontSize + 'px ' + mark.fontFamily
        context.textAlign = 'center'
        context.textBaseline = 'alphabetic'
        context.fillText(mark.text, mark.x, mark.y)
        break
      case 'circle':
      case 'arc':
        context.beginPath()
        context.arc(
          0,
          0,
          17,
          mark.type === 'arc' ? mark.start : 0,
          mark.type === 'arc' ? mark.end : tau
        )
        context.lineWidth = 8
        context.lineCap = 'butt'
        context.strokeStyle = mark.stroke!
        context.stroke()
        break
    }
  }
}

function vectors(marks: readonly Mark[]): GraphSvgPrimitive[] {
  return marks.map((mark) =>
    mark.type === 'arc'
      ? {
          type: 'path',
          commands: [
            ['M', 17 * Math.cos(mark.start), 17 * Math.sin(mark.start)],
            [
              'A',
              17,
              17,
              0,
              mark.end - mark.start > Math.PI ? 1 : 0,
              1,
              17 * Math.cos(mark.end),
              17 * Math.sin(mark.end)
            ]
          ],
          fill: 'none',
          stroke: mark.stroke,
          strokeWidth: 8
        }
      : mark.type === 'circle'
        ? { ...mark, fill: 'none' }
        : mark
  )
}

function visual(mode: ChartMode, distribution: Distribution): CanvasNodeVisual {
  const marks = chartMarks(mode, distribution)
  const svg = vectors(marks)
  return {
    bounds: () => ({ minX: -28, maxX: 28, minY: -22, maxY: 22 }),
    draw: (context) => paint(context, marks),
    svg: () => svg,
    hitTest: ({ x, y }) => Math.abs(x) <= 28 && Math.abs(y) <= 22
  }
}

export function mountNodeMicrocharts(
  host: HTMLElement,
  onSelect: (id: string) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: services.map(({ id, label, x, y }) => ({
        id,
        label,
        position: { x, y }
      })),
      edges: services.slice(1).map(({ id }, index) => ({
        id: 'flow-' + id,
        source: services[index].id,
        target: id
      }))
    },
    theme: {
      backgroundColor: '#f8fafc',
      node: { shape: 'rounded-rect', fill: '#ffffff', stroke: '#475569' },
      label: { fill: '#0f172a' }
    },
    interactionStyles: {
      selection: { node: { stroke: '#0f172a', strokeWidth: 3 } }
    }
  })
  engine.mount(host)
  // The measured card owns picking and edge attachment for both decorations.
  engine.updateNodeMeasurements(
    services.map(({ id }) => ({ id, width: 84, height: 48 }))
  )

  function select(id: string) {
    engine.setInteractionState({ selectedNodeIds: [id] })
    onSelect(id)
  }

  const detach = attachGraphInput(host, engine, renderer, {
    policy: { drag: false },
    onClick(pick) {
      if (pick?.type === 'node') select(String(pick.nodeId))
    }
  })
  const modes = {
    ring: new Map(
      microchartServices.map(({ id, distribution }) => [
        String(id),
        visual('ring', distribution)
      ])
    ),
    bars: new Map(
      microchartServices.map(({ id, distribution }) => [
        String(id),
        visual('bars', distribution)
      ])
    )
  }
  function setMode(mode: ChartMode) {
    renderer.setVisuals({
      node: ({ id }) => modes[mode].get(String(id)) ?? null
    })
  }
  setMode('ring')
  select('gateway')

  return {
    select,
    setMode,
    zoom(zoom: number) {
      engine.setViewport({ zoom })
    },
    png() {
      engine.render()
      return renderer.exportImage({
        scope: 'graph',
        type: 'image/png',
        padding: 12,
        pixelRatio: 1
      })
    },
    svg() {
      engine.render()
      return renderer.exportSvg({
        scope: 'graph',
        padding: 12,
        unsupportedVisuals: 'error'
      })
    },
    destroy() {
      detach()
      engine.destroy()
      renderer.destroy()
    }
  }
}

export function measureMicrocharts(doc: Document) {
  const canvas = doc.createElement('canvas')
  canvas.width = 280
  canvas.height = 58
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable.')
  const modes = ['ring', 'bars'] as const
  const samples = [[], []] as [number[][], number[][]]
  const repeats = 40
  const markCount = [0, 0]
  for (let trial = -3; trial < 9; trial++) {
    for (const index of trial % 2 === 0
      ? ([0, 1] as const)
      : ([1, 0] as const)) {
      const mode = modes[index]
      const before = performance.now()
      let prepared: Mark[][] = []
      for (let repeat = 0; repeat < repeats; repeat++)
        prepared = services.map(({ values }) =>
          chartMarks(mode, prepareDistribution(values))
        )
      const afterPrepare = performance.now()
      for (let repeat = 0; repeat < repeats; repeat++) {
        context.resetTransform()
        context.clearRect(0, 0, canvas.width, canvas.height)
        prepared.forEach((marks, index) => {
          context.setTransform(1, 0, 0, 1, 35 + index * 70, 29)
          paint(context, marks)
        })
      }
      const afterDraw = performance.now()
      if (trial >= 0)
        samples[index].push([
          (afterPrepare - before) / repeats,
          (afterDraw - afterPrepare) / repeats
        ])
      markCount[index] = prepared.reduce(
        (total, marks) => total + marks.length,
        0
      )
    }
  }
  return modes.map((mode, index) => ({
    mode,
    marks: markCount[index],
    prepareMs: samples[index as 0 | 1]
      .map((sample) => sample[0])
      .sort((a, b) => a - b)[4],
    drawMs: samples[index as 0 | 1]
      .map((sample) => sample[1])
      .sort((a, b) => a - b)[4]
  }))
}
