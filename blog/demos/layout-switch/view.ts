import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import type { AdditionalLabel } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createForceLayout,
  createGridLayout,
  createHierarchicalLayout,
  createRadialLayout
} from '@graphspotlight/layouts'
import type { GraphLayout, LayoutResult } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createAtlasTheme
} from '@graphspotlight/renderer'
import { colorMode } from '../../../examples/shared/product-appearance'

export type LayoutName = 'hierarchy' | 'force' | 'rings' | 'circle' | 'grid'
type Kind = 'source' | 'table' | 'model' | 'report'
type Point = { readonly x: number; readonly y: number }
type Box = { x: number; y: number; w: number; h: number }

export const kinds: Readonly<Record<Kind, readonly string[]>> = {
  source: ['Shop', 'Payments', 'Ads', 'Support'],
  table: ['Orders', 'Customers', 'Charges', 'Refunds', 'Campaigns', 'Tickets'],
  model: ['Revenue', 'Retention', 'Ad return', 'Churn'],
  report: ['Finance', 'Board', 'Marketing', 'Care']
}
export const names = Object.values(kinds).flat()
export const flows: readonly (readonly [string, string])[] = [
  ['Shop', 'Orders'],
  ['Shop', 'Customers'],
  ['Payments', 'Charges'],
  ['Payments', 'Refunds'],
  ['Ads', 'Campaigns'],
  ['Support', 'Tickets'],
  ['Orders', 'Revenue'],
  ['Charges', 'Revenue'],
  ['Refunds', 'Revenue'],
  ['Orders', 'Retention'],
  ['Customers', 'Retention'],
  ['Orders', 'Ad return'],
  ['Campaigns', 'Ad return'],
  ['Orders', 'Churn'],
  ['Tickets', 'Churn'],
  ['Revenue', 'Finance'],
  ['Revenue', 'Board'],
  ['Retention', 'Board'],
  ['Retention', 'Marketing'],
  ['Ad return', 'Marketing'],
  ['Churn', 'Care']
]

const nodeRadius = 9
const fontFamily = 'system-ui, sans-serif'
const root = document.documentElement
const shapes = {
  source: 'circle',
  table: 'square',
  model: 'diamond',
  report: 'circle'
} as const

function toGraph(): RawGraph {
  const css = getComputedStyle(root)
  const color = (name: string) => css.getPropertyValue(name).trim()
  return {
    nodes: Object.entries(kinds).flatMap(([kind, ids]) =>
      ids.map((id) => ({
        id,
        attributes: {
          [GRAPHORA_STYLE_ATTRIBUTE]: {
            shape: shapes[kind as Kind],
            fill: color(`--demo-${kind}`),
            stroke: color(`--demo-${kind}-stroke`)
          }
        }
      }))
    ),
    edges: flows.map(([source, target]) => ({
      id: `${source}->${target}`,
      source,
      target
    }))
  }
}

function createLayout(
  name: LayoutName,
  marked: string,
  wide: boolean
): GraphLayout {
  if (name === 'hierarchy') return createHierarchicalLayout({ direction: 'LR' })
  if (name === 'force') return createForceLayout({ spacing: 'labels' })
  if (name === 'rings')
    return createRadialLayout({ rootId: marked, startAngle: Math.PI / 2 })
  if (name === 'circle')
    return createCircularLayout({ startAngle: -Math.PI / 2 })
  return createGridLayout({ columns: wide ? 6 : 3 })
}

/**
 * Scale the positions to the space in pixels, so that the camera can stay at
 * zoom 1. Rows and columns may stretch; the other layouts keep their shape.
 */
function fit(
  result: LayoutResult,
  name: LayoutName,
  width: number,
  height: number
): LayoutResult {
  // Directions mean nothing in a force layout, so turn it on a tall screen.
  const turned = name === 'force' && height > width
  const points = result.positions.map(({ position }) =>
    turned ? { x: position.y, y: position.x } : position
  )
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  const margin = name === 'circle' ? 78 : name === 'rings' ? 46 : 40
  let x = (width - 2 * margin) / Math.max(1, right - left)
  let y = (height - 84) / Math.max(1, bottom - top)
  if (name !== 'hierarchy' && name !== 'grid') x = y = Math.min(x, y)
  return {
    positions: result.positions.map((entry, index) => ({
      ...entry,
      position: {
        x: (points[index].x - (left + right) / 2) * x,
        y: (points[index].y - (top + bottom) / 2) * y
      }
    })),
    bounds: null
  }
}

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** How much of the line from a to b runs through the box, in sampled pixels. */
function lineInside(a: Point, b: Point, box: Box): number {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4)
  let inside = 0
  for (let step = 0; step <= steps; step++) {
    const x = a.x + ((b.x - a.x) * step) / steps
    const y = a.y + ((b.y - a.y) * step) / steps
    if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h)
      inside += 4
  }
  return inside
}

/** Pick a side for each name that stays clear of nodes, names and lines. */
function placeNames(
  at: ReadonlyMap<string, Point>,
  width: number,
  height: number,
  marked: string,
  outward: boolean
): AdditionalLabel[] {
  const fontSize = width < 600 ? 12 : 13
  const context = document.createElement('canvas').getContext('2d')!
  context.font = `700 ${fontSize}px ${fontFamily}`
  const h = fontSize + 5
  const candidates = new Map(
    names.map((name) => {
      const w = context.measureText(name).width + 4
      const { x, y } = at.get(name)!
      const away = nodeRadius + (name === marked ? 8 : 5)
      const beside = away + w / 2
      const level = away + h / 2
      const centers: Point[] = [
        { x: 0, y: level },
        { x: 0, y: -level },
        { x: beside, y: 0 },
        { x: -beside, y: 0 },
        ...[1, -1].flatMap((sx) =>
          [1, -1].map((sy) => ({ x: sx * (w / 2 + 5), y: sy * (level - 3) }))
        )
      ]
      return [
        name,
        centers.map((center, index) => {
          const box = { x: x + center.x - w / 2, y: y + center.y - h / 2, w, h }
          const outside =
            Math.max(0, -width / 2 + 3 - box.x) +
            Math.max(0, box.x + w - width / 2 + 3) +
            Math.max(0, -height / 2 + 3 - box.y) +
            Math.max(0, box.y + h - height / 2 + 3)
          let cost = index + outside * 1000
          // On a circle, names belong outside, where no lines are.
          if (outward)
            cost +=
              80 *
              (1 -
                (center.x * x + center.y * y) /
                  (Math.hypot(center.x, center.y) * Math.hypot(x, y)))
          for (const [other, point] of at)
            if (other !== name)
              cost +=
                40 *
                overlap(box, {
                  x: point.x - nodeRadius - 3,
                  y: point.y - nodeRadius - 3,
                  w: 2 * nodeRadius + 6,
                  h: 2 * nodeRadius + 6
                })
          for (const [source, target] of flows)
            cost += 2 * lineInside(at.get(source)!, at.get(target)!, box)
          return { center, box, cost }
        })
      ] as const
    })
  )
  const chosen = new Map(
    names.map((name) => [name, candidates.get(name)![0]] as const)
  )
  for (let pass = 0; pass < 8; pass++)
    for (const name of names) {
      const total = (item: { box: Box; cost: number }) => {
        let cost = item.cost
        for (const [other, { box }] of chosen)
          if (other !== name) cost += 40 * overlap(item.box, box)
        return cost
      }
      chosen.set(
        name,
        candidates
          .get(name)!
          .reduce((best, next) => (total(next) < total(best) ? next : best))
      )
    }
  // The usual place is below the node. Offsets are pixels from there.
  const usual = nodeRadius + 4 + fontSize * 0.6 + 1
  return names.map((name) => {
    const { center } = chosen.get(name)!
    return {
      id: `name:${name}`,
      ownerType: 'node',
      ownerId: name,
      text: name,
      style: {
        fontSize,
        fontFamily,
        fontWeight: name === marked ? '700' : '600'
      },
      screenOffset: { x: center.x, y: center.y - usual }
    }
  })
}

/** Colors of a page that shows the graph on its own ground. */
export interface ViewColors {
  readonly paper: string
  readonly accent: string
  readonly onAccent: string
}

export function createView(container: HTMLElement, colors?: ViewColors) {
  const atlas = createAtlasTheme(colorMode(root))
  const engine = createGraphEngine({
    graph: toGraph(),
    renderer: new CanvasGraphRenderer({
      labels: { mode: 'all', nodeGap: 4, haloWidth: 3 }
    }),
    theme: {
      ...atlas.theme,
      ...(colors && { backgroundColor: colors.paper }),
      node: { ...atlas.theme.node, radius: nodeRadius },
      label: { ...atlas.theme.label, backgroundFill: 'transparent' }
    },
    interactionStyles: colors
      ? {
          ...atlas.interactionStyles,
          selection: {
            node: { stroke: colors.accent, strokeWidth: 3.25 },
            edge: { stroke: colors.accent, strokeWidth: 3.25 },
            label: {
              ...atlas.interactionStyles.selection.label,
              fill: colors.onAccent,
              backgroundFill: colors.accent
            }
          }
        }
      : atlas.interactionStyles
  })
  // Without positions, so that the force layout does not start from the view
  // that happens to be on screen.
  const input = engine.viewSnapshot()
  let current: { name: LayoutName; marked: string } | undefined
  let run = 0
  engine.mount(container)

  async function show(
    name: LayoutName,
    marked: string,
    durationMs: number
  ): Promise<void> {
    current = { name, marked }
    const id = ++run
    const { width, height } = engine.getViewport()
    if (width === 0 || height === 0) return
    const layout = createLayout(name, marked, width > 600)
    const result = fit(await layout.run(input), name, width, height)
    if (id !== run) return
    engine.setViewport({ center: { x: 0, y: 0 }, zoom: 1 })
    engine.setInteractionState({
      selectedNodeIds: [marked],
      selectedEdgeIds: flows
        .filter((flow) => flow.includes(marked))
        .map(([source, target]) => `${source}->${target}`)
    })
    engine.setAdditionalLabels(
      placeNames(
        new Map(
          result.positions.map((entry) => [String(entry.id), entry.position])
        ),
        width,
        height,
        marked,
        name === 'circle'
      )
    )
    await engine.animateLayoutResult(result, { durationMs }).finished
  }

  engine.onLifecycle('render:after', ({ reasons }) => {
    if (current && reasons.includes('resize'))
      void show(current.name, current.marked, 0)
  })

  return {
    show,
    nodeAt(event: MouseEvent): string | null {
      const { left, top } = container.getBoundingClientRect()
      const hit = engine.pick({
        x: event.clientX - left,
        y: event.clientY - top
      })
      return hit?.type === 'node' ? String(hit.nodeId) : null
    },
    destroy(): void {
      run++
      engine.destroy()
    }
  }
}
