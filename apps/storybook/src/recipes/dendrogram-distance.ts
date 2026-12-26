import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import type { GraphLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type GraphSvgPrimitive
} from '@graphspotlight/renderer'

export const leafIds = ['a', 'b', 'c', 'd'] as const
type LeafId = (typeof leafIds)[number]
type MergeId = 'ab' | 'cd' | 'all'
type FixtureId = LeafId | MergeId
const merges = {
  ab: { children: ['a', 'b'], height: 2 },
  cd: { children: ['c', 'd'], height: 5 },
  all: { children: ['ab', 'cd'], height: 7 }
} as const satisfies Record<
  MergeId,
  { readonly children: readonly FixtureId[]; readonly height: number }
>
const mergeIds = ['ab', 'cd', 'all'] as const
export const maxCut = merges.all.height
export const initialCut = 3

// Four services with one synthetic profile measurement: 0, 2, 9 and 14.
// Single linkage yields the supplied merges above. This recipe draws them.
const isLeaf = (id: string): id is LeafId => leafIds.some((leaf) => leaf === id)
const worldY = (height: number) => -24 * height
const positions = {
  a: { x: 0, y: 0 },
  b: { x: 74, y: 0 },
  c: { x: 148, y: 0 },
  d: { x: 222, y: 0 },
  ab: { x: 37, y: worldY(merges.ab.height) },
  cd: { x: 185, y: worldY(merges.cd.height) },
  all: { x: 111, y: worldY(maxCut) }
} as const

function leavesOf(id: FixtureId): LeafId[] {
  return isLeaf(id) ? [id] : merges[id].children.flatMap(leavesOf)
}

function groupsAt(cut: number, id: FixtureId = 'all'): LeafId[][] {
  if (isLeaf(id) || merges[id].height <= cut) return [leavesOf(id)]
  return merges[id].children.flatMap((child) => groupsAt(cut, child))
}

const graph = {
  nodes: [
    ...leafIds.map((id) => ({
      id,
      label: id.toUpperCase(),
      position: positions[id]
    })),
    ...mergeIds.map((id) => ({ id, position: positions[id] }))
  ],
  edges: mergeIds.flatMap((source) =>
    merges[source].children.map((target) => ({
      id: source + '-' + target,
      source,
      target,
      directed: false
    }))
  )
}

const routes: GraphLayout = {
  name: 'synthetic-dendrogram',
  capabilities: { edgeRoutes: true, nodeGeometry: 'required' },
  run(snapshot, context) {
    if (!context?.geometry) throw new Error('Expected measured fixture nodes.')
    return {
      positions: [],
      bounds: snapshot.bounds,
      provenance: context.geometry.provenance,
      edgeRoutes: {
        mode: 'replace',
        items: snapshot.edges.map((edge) => {
          const parent = positions[edge.source as MergeId]
          const child = positions[edge.target as FixtureId]
          return {
            id: edge.id,
            key: edge.key,
            kind: 'polyline',
            points: [parent, { x: child.x, y: parent.y }, child]
          }
        })
      }
    }
  }
}

const axisInk = '#345563'
const cutInk = '#8b2c57'
const axisX = -28
const axisTicks = [0, ...mergeIds.map((id) => merges[id].height)]
const axis = [
  {
    type: 'line',
    x1: axisX,
    y1: 0,
    x2: axisX,
    y2: worldY(maxCut),
    stroke: axisInk
  },
  ...axisTicks.flatMap((n) => [
    {
      type: 'line' as const,
      x1: axisX - 4,
      y1: worldY(n),
      x2: axisX + 4,
      y2: worldY(n),
      stroke: axisInk
    },
    {
      type: 'text' as const,
      x: axisX - 10,
      y: worldY(n) + 4,
      text: String(n),
      textAnchor: 'end' as const,
      fontSize: 14,
      fontFamily: 'sans-serif',
      fill: axisInk
    }
  ]),
  {
    type: 'text',
    x: axisX,
    y: worldY(maxCut) - 12,
    text: 'Distance',
    fontSize: 15,
    fontFamily: 'sans-serif',
    fill: axisInk
  }
] as const satisfies readonly GraphSvgPrimitive[]

export interface DistanceReadout {
  readonly cut: number
  readonly selected: LeafId
  readonly group: readonly LeafId[]
  readonly groups: readonly (readonly LeafId[])[]
  readonly leaves: readonly { id: LeafId; point: { x: number; y: number } }[]
}

export function mountDendrogramDistance(
  surface: HTMLElement,
  publish: (view: DistanceReadout) => void
) {
  const renderer = new CanvasGraphRenderer({ labels: { mode: 'all' } })
  const engine = createGraphEngine({
    graph,
    renderer,
    resizeObserverFactory: null,
    theme: {
      backgroundColor: '#f4f8fa',
      node: { radius: 8, fill: '#c8e5df', stroke: axisInk, strokeWidth: 2 },
      edge: { stroke: axisInk, strokeWidth: 2, cornerRadius: 0 },
      label: { fill: '#173643', fontSize: 15 }
    },
    interactionStyles: {
      selection: { node: { stroke: '#244ee0', strokeWidth: 4 } }
    },
    styleRules: {
      nodes: [
        {
          id: 'merge-point',
          when: ({ id }) => typeof id === 'string' && !isLeaf(id),
          appearance: { node: { radius: 3, fill: axisInk } }
        }
      ]
    }
  })
  let cut = initialCut
  let selected: LeafId = 'a'
  let active = true
  let ready = false

  const marks = () =>
    [
      ...axis,
      {
        type: 'line',
        x1: axisX,
        y1: worldY(cut),
        x2: 232,
        y2: worldY(cut),
        stroke: cutInk,
        strokeDash: [5, 4]
      },
      {
        type: 'text',
        x: 232,
        y: worldY(maxCut) - 12,
        text: 'Cut ' + cut,
        textAnchor: 'end',
        fontSize: 15,
        fontFamily: 'sans-serif',
        fill: cutInk
      }
    ] as const

  renderer.addLayer({
    id: 'distance-and-cut-axis',
    type: 'canvas',
    coordinates: 'world',
    order: 'background',
    draw(canvas) {
      for (const mark of marks()) {
        if (mark.type === 'text') {
          canvas.font = mark.fontSize + 'px ' + mark.fontFamily
          canvas.textAlign = 'textAnchor' in mark ? mark.textAnchor : 'start'
          canvas.fillStyle = mark.fill
          canvas.fillText(mark.text, mark.x, mark.y)
        } else {
          canvas.strokeStyle = mark.stroke
          canvas.lineWidth = 1
          canvas.setLineDash('strokeDash' in mark ? [...mark.strokeDash] : [])
          canvas.beginPath()
          canvas.moveTo(mark.x1, mark.y1)
          canvas.lineTo(mark.x2, mark.y2)
          canvas.stroke()
        }
      }
    },
    svg: marks
  })

  function update() {
    if (!ready || !active) return
    const groups = groupsAt(cut)
    const viewport = engine.getViewport()
    engine.render()
    publish({
      cut,
      selected,
      group: groups.find((group) => group.includes(selected))!,
      groups,
      leaves: leafIds.map((id) => ({
        id,
        point: worldToScreen(viewport, positions[id])
      }))
    })
  }

  function select(id: LeafId) {
    selected = id
    engine.setInteractionState({ selectedNodeIds: [id] })
    update()
  }

  function fit() {
    const { clientWidth: width, clientHeight: height } = surface
    if (!width || !height) return
    engine.resize({ width, height })
    // Include the world-space axis and its labels as well as the actual graph.
    engine.setViewport({
      center: { x: 88, y: -84 },
      zoom: Math.min(width / 318, height / 240)
    })
    update()
  }

  engine.mount(surface)
  const resize = new ResizeObserver(fit)
  resize.observe(surface)
  fit()
  const detach = attachGraphInput(surface, engine, renderer, {
    policy: {
      pan: false,
      zoom: false,
      hover: false,
      drag: false,
      selection: false
    },
    onClick(hit) {
      if (
        ready &&
        hit?.type === 'node' &&
        typeof hit.nodeId === 'string' &&
        isLeaf(hit.nodeId)
      )
        select(hit.nodeId)
    }
  })

  return {
    ready: engine
      .startLayout(routes, {
        measureNodes: { padding: 0 },
        output: { edgeRoutes: 'required' },
        fitToView: false
      })
      .finished.then(() => {
        if (!active) return
        ready = true
        select(selected)
      }),
    select,
    setCut(next: number) {
      if (!Number.isFinite(next) || next < 0 || next > maxCut) return
      cut = next
      update()
    },
    svg() {
      engine.render()
      return renderer.exportSvg({
        scope: 'viewport',
        unsupportedVisuals: 'error'
      })
    },
    destroy() {
      active = false
      resize.disconnect()
      detach()
      engine.destroy()
    }
  }
}
