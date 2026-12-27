import type { GraphId, Point } from '@graphspotlight/core'
import type { ViewportState } from '@graphspotlight/renderer'
import type { GraphInputHost } from './pointer-controller.js'
import { resolveSnapDrag, type GraphSnapDragPolicy } from './snap-policy.js'

type Axis = 'x' | 'y'
/** From the start to the end of a box on one axis. */
type Span = readonly [number, number]
interface Box {
  readonly x: Span
  readonly y: Span
}
interface Match {
  readonly shift: number
  /** World position of a line across the screen. Spacing has gaps instead. */
  readonly gaps?: number
}
export interface DragSnapMove {
  /** View keys of the nodes that move. */
  readonly keys: () => readonly string[]
  /** Where the grabbed node was at the start. It lands on the grid. */
  readonly from: Readonly<Point>
  /** Where the grabbed node is now. The first call can come late in a drag. */
  readonly at: Readonly<Point>
  readonly delta: Readonly<Point>
  readonly viewport: ViewportState
  readonly policy: true | GraphSnapDragPolicy
}
export interface DragSnap {
  /** Returns the delta that brings the nodes into line, and shows why. */
  move(input: DragSnapMove): Readonly<Point>
  /** Takes the lines away while the nodes move freely. */
  hide(): void
  end(): void
}

/** What an engine offers beyond the smallest input host. */
interface Bodies {
  createLayoutGeometry(): {
    readonly nodes: readonly {
      readonly id: GraphId
      readonly key: string
      readonly size: { readonly width: number; readonly height: number }
    }[]
  }
  viewSnapshot(): {
    readonly nodes: readonly {
      readonly key: string
      readonly position: Readonly<Point>
    }[]
  }
}

const NS = 'http://www.w3.org/2000/svg'
const AXES = ['x', 'y'] as const
const other = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x')
const middle = ([from, to]: Span): number => (from + to) / 2
const moved = ([from, to]: Span, by: number): Span => [from + by, to + by]
const overlaps = (a: Span, b: Span): boolean => a[0] < b[1] && b[0] < a[1]

/** Calls back for the centers and edges of two boxes that are near each other. */
function eachShift(
  box: Span,
  target: Span,
  reach: number,
  report: (shift: number, at: number) => void
): void {
  const [from, to] = box
  const [low, high] = target
  // Most boxes are far away, and this runs for all of them on every move.
  if (low - to > reach || from - high > reach) return
  const test = (at: number, goal: number): void => {
    if (Math.abs(goal - at) <= reach) report(goal - at, at)
  }
  test(middle(box), middle(target))
  test(from, low)
  test(to, high)
  test(to, low)
  test(from, high)
}

/** The nearest boxes before and after `box` in the same row or column. */
function neighbors(
  boxes: readonly Box[],
  box: Box,
  axis: Axis,
  slack: number
): readonly [Box | undefined, Box | undefined] {
  const across = other(axis)
  let before: Box | undefined
  let after: Box | undefined
  for (const candidate of boxes) {
    if (candidate === box || !overlaps(candidate[across], box[across])) continue
    if (candidate[axis][1] <= box[axis][0] + slack) {
      if (!before || candidate[axis][1] > before[axis][1]) before = candidate
    } else if (candidate[axis][0] >= box[axis][1] - slack) {
      if (!after || candidate[axis][0] < after[axis][0]) after = candidate
    }
  }
  return [before, after]
}

/** Lines up dragged nodes with the nodes around them, or with a grid. */
export function createDragSnap(
  host: Pick<GraphInputHost, 'getViewport'>,
  surface: () => HTMLElement | null | undefined
): DragSnap {
  let start: { readonly box: Box; readonly others: readonly Box[] } | null =
    null
  let svg: SVGSVGElement | null = null

  /** Lines to nodes that nobody sees would only confuse. */
  let seen: { readonly view: string; readonly boxes: readonly Box[] } | null =
    null
  const inView = ({ center, width, height, zoom }: ViewportState) => {
    if (!start) return []
    const view = [center.x, center.y, width, height, zoom].join()
    if (seen?.view === view) return seen.boxes
    const x = moved([-width / 2 / zoom, width / 2 / zoom], center.x)
    const y = moved([-height / 2 / zoom, height / 2 / zoom], center.y)
    const boxes = start.others.filter(
      (box) => overlaps(box.x, x) && overlaps(box.y, y)
    )
    seen = { view, boxes }
    return boxes
  }
  /** The size and place of every node, read once for each drag. */
  const capture = (
    keys: readonly string[],
    back: Readonly<Point>
  ): typeof start => {
    const source = host as Partial<Bodies>
    if (!source.createLayoutGeometry || !source.viewSnapshot) return null
    const sizes = new Map(
      source.createLayoutGeometry().nodes.map(({ key, size }) => [key, size])
    )
    const dragged = new Set(keys)
    const others: Box[] = []
    let box: Box | undefined
    for (const { key, position } of source.viewSnapshot().nodes) {
      const { width = 0, height = 0 } = sizes.get(key) ?? {}
      const body: Box = {
        x: [position.x - width / 2, position.x + width / 2],
        y: [position.y - height / 2, position.y + height / 2]
      }
      if (!dragged.has(key)) others.push(body)
      else
        box = box
          ? {
              x: [Math.min(box.x[0], body.x[0]), Math.max(box.x[1], body.x[1])],
              y: [Math.min(box.y[0], body.y[0]), Math.max(box.y[1], body.y[1])]
            }
          : body
    }
    return box
      ? { box: { x: moved(box.x, back.x), y: moved(box.y, back.y) }, others }
      : null
  }

  const draw = (path: string, viewport: ViewportState, color: string): void => {
    if (!svg) {
      const parent = surface()
      if (!parent || !path) return
      svg = parent.ownerDocument.createElementNS(NS, 'svg')
      svg.setAttribute('aria-hidden', 'true')
      svg.setAttribute('data-graphspotlight-guides', '')
      svg.style.cssText =
        'position:absolute;left:0;top:0;pointer-events:none;z-index:3;overflow:hidden'
      const line = parent.ownerDocument.createElementNS(NS, 'path')
      line.setAttribute('fill', 'none')
      line.setAttribute('stroke-width', '1')
      svg.append(line)
      parent.append(svg)
      // The graph element may not be positioned, so measure where 0, 0 ends up.
      const goal = parent.getBoundingClientRect()
      const origin = svg.getBoundingClientRect()
      svg.style.left = `${goal.left + parent.clientLeft - origin.left}px`
      svg.style.top = `${goal.top + parent.clientTop - origin.top}px`
    }
    svg.style.width = `${viewport.width}px`
    svg.style.height = `${viewport.height}px`
    const line = svg.firstElementChild!
    line.setAttribute('stroke', color)
    line.setAttribute('d', path)
  }
  const hide = (): void => {
    svg?.remove()
    svg = null
  }

  return {
    hide,
    end() {
      start = seen = null
      hide()
    },
    move({ keys, from, at: now, delta, viewport, policy }) {
      const { grid, guides, spacing, tolerancePx, color } =
        resolveSnapDrag(policy)
      start ??=
        guides || spacing
          ? capture(keys(), { x: from.x - now.x, y: from.y - now.y })
          : null
      const reach = tolerancePx / viewport.zoom
      const visible = inView(viewport)
      const result = { x: delta.x, y: delta.y }
      const matched: Partial<Record<Axis, Match>> = {}
      const at = (): Box => ({
        x: moved(start!.box.x, result.x),
        y: moved(start!.box.y, result.y)
      })
      for (const axis of AXES) {
        let best: Match | undefined
        const offer = (match: Match): void => {
          const distance = Math.abs(match.shift)
          if (distance <= reach && (!best || distance < Math.abs(best.shift)))
            best = match
        }
        if (start) {
          const box = at()
          if (guides)
            for (const target of visible)
              eachShift(box[axis], target[axis], reach, (shift) =>
                offer({ shift })
              )
          if (spacing) {
            const [before, after] = neighbors(visible, box, axis, reach)
            if (before && after) {
              const free = after[axis][0] - before[axis][1]
              const size = box[axis][1] - box[axis][0]
              if (free > size)
                offer({
                  shift: before[axis][1] + (free - size) / 2 - box[axis][0],
                  gaps: (free - size) / 2
                })
            }
            const further = before && neighbors(visible, before, axis, 0)[0]
            if (further) {
              const gaps = before[axis][0] - further[axis][1]
              offer({ shift: before[axis][1] + gaps - box[axis][0], gaps })
            }
            const beyond = after && neighbors(visible, after, axis, 0)[1]
            if (beyond) {
              const gaps = beyond[axis][0] - after[axis][1]
              offer({ shift: after[axis][0] - gaps - box[axis][1], gaps })
            }
          }
        }
        if (best) {
          matched[axis] = best
          result[axis] += best.shift
        } else if (grid) {
          const size = typeof grid === 'number' ? grid : grid[axis]
          result[axis] =
            Math.round((from[axis] + delta[axis]) / size) * size - from[axis]
        }
      }

      let path = ''
      const line = (axis: Axis, value: number, [low, high]: Span): void => {
        const across = other(axis)
        const place = (on: Axis, world: number): string =>
          (
            (world - viewport.center[on]) * viewport.zoom +
            (on === 'x' ? viewport.width : viewport.height) / 2
          ).toFixed(1)
        path +=
          axis === 'x'
            ? `M${place(axis, value)} ${place(across, low)}V${place(across, high)}`
            : `M${place(across, low)} ${place(axis, value)}H${place(across, high)}`
      }
      for (const axis of AXES) {
        const match = matched[axis]
        if (!match || !start) continue
        const across = other(axis)
        const box = at()
        const { gaps } = match
        // Rounding must not hide a line that the nodes share.
        const close = 1e-3 / viewport.zoom
        if (gaps !== undefined) {
          const chain = [box]
          for (const side of [0, 1] as const) {
            let from = box
            for (let step = 0; step < 2; step += 1) {
              const next = neighbors(visible, from, axis, close)[side]
              if (!next) break
              const [first, second] = side ? [from, next] : [next, from]
              if (Math.abs(second[axis][0] - first[axis][1] - gaps) > close)
                break
              const row = middle([
                Math.max(first[across][0], second[across][0]),
                Math.min(first[across][1], second[across][1])
              ])
              line(across, row, [first[axis][1], second[axis][0]])
              for (const edge of [first[axis][1], second[axis][0]])
                line(axis, edge, [
                  row - 4 / viewport.zoom,
                  row + 4 / viewport.zoom
                ])
              chain.push(next)
              from = next
            }
          }
          continue
        }
        const lines = new Map<number, Span>()
        for (const target of visible)
          eachShift(box[axis], target[axis], close, (_shift, value) => {
            const span = lines.get(value) ?? box[across]
            lines.set(value, [
              Math.min(span[0], target[across][0]),
              Math.max(span[1], target[across][1])
            ])
          })
        // Nodes of one size share three lines. The one in the middle says it.
        const centre = lines.get(middle(box[axis]))
        for (const [value, span] of centre
          ? [[middle(box[axis]), centre] as const]
          : lines)
          line(axis, value, span)
      }
      draw(path, viewport, color)
      return result
    }
  }
}
