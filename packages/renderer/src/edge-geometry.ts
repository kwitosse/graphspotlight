import type { RenderEdge, RenderNode, RenderSnapshot } from './contract.js'
import { worldToScreen, type ScreenPoint } from './viewport.js'

export type EdgePathGeometry =
  | {
      readonly kind: 'line'
      readonly source: ScreenPoint
      readonly target: ScreenPoint
      readonly arrowFrom: ScreenPoint
      readonly label: ScreenPoint
    }
  | {
      readonly kind: 'quadratic'
      readonly source: ScreenPoint
      readonly control: ScreenPoint
      readonly target: ScreenPoint
      readonly arrowFrom: ScreenPoint
      readonly label: ScreenPoint
    }
  | {
      readonly kind: 'loop'
      readonly center: ScreenPoint
      readonly radius: number
      readonly startAngle: number
      readonly endAngle: number
      readonly counterclockwise: boolean
      readonly arrowFrom: ScreenPoint
      readonly target: ScreenPoint
      readonly label: ScreenPoint
    }

export function resolveEdgeGeometries<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>
): ReadonlyMap<string, EdgePathGeometry> {
  const nodes = new Map(snapshot.nodes.map((node) => [node.key, node]))
  const groups = new Map<string, RenderEdge<EdgeData>[]>()
  for (const edge of snapshot.edges) {
    const key =
      edge.sourceKey === edge.targetKey
        ? JSON.stringify(['loop', edge.sourceKey])
        : JSON.stringify([
            'pair',
            ...[edge.sourceKey, edge.targetKey].sort(compareKeys)
          ])
    const group = groups.get(key) ?? []
    group.push(edge)
    groups.set(key, group)
  }

  const result = new Map<string, EdgePathGeometry>()
  for (const group of groups.values()) {
    group.sort((a, b) => compareKeys(a.key, b.key))
    group.forEach((edge, index) => {
      result.set(edge.key, edgePath(snapshot, edge, nodes, index, group.length))
    })
  }
  return result
}

function edgePath<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  edge: RenderEdge<EdgeData>,
  nodes: ReadonlyMap<string, RenderNode<NodeData>>,
  index: number,
  count: number
): EdgePathGeometry {
  const source = worldToScreen(snapshot.viewport, edge.sourcePoint)
  const rawTarget = worldToScreen(snapshot.viewport, edge.targetPoint)
  const targetNode = nodes.get(edge.targetKey)
  const targetRadius =
    targetNode?.radius === undefined
      ? 0
      : targetNode.radius * snapshot.viewport.zoom

  if (edge.sourceKey === edge.targetKey) {
    const node = nodes.get(edge.sourceKey)
    const nodeRadius = (node?.radius ?? 12) * snapshot.viewport.zoom
    const radius = Math.max(18, nodeRadius * 1.15) + index * 10
    const center = { x: source.x, y: source.y - radius - nodeRadius * 0.55 }
    const distance = source.y - center.y
    const along =
      (radius * radius - nodeRadius * nodeRadius + distance * distance) /
      (2 * distance)
    const across = Math.sqrt(Math.max(0, radius * radius - along * along))
    const startAngle = Math.atan2(along, across)
    const endAngle = Math.atan2(along, -across)
    const target = circlePoint(center, radius, endAngle)
    const arrowFrom = circlePoint(center, radius, endAngle + 0.12)
    return {
      kind: 'loop',
      center,
      radius,
      startAngle,
      endAngle,
      counterclockwise: true,
      arrowFrom,
      target,
      label: { x: center.x, y: center.y - radius - 6 }
    }
  }

  const shouldCurve = edge.style.curved || count > 1
  if (!shouldCurve) {
    const target = clipTarget(source, rawTarget, targetRadius, edge)
    return {
      kind: 'line',
      source,
      target,
      arrowFrom: source,
      label: midpoint(source, target)
    }
  }

  const canonicalForward =
    count === 1 || compareKeys(edge.sourceKey, edge.targetKey) <= 0
  const slot = count === 1 ? 1 : index - (count - 1) / 2
  const signedSlot = slot === 0 ? 0.65 : slot
  const canonicalSource = canonicalForward ? source : rawTarget
  const canonicalTarget = canonicalForward ? rawTarget : source
  const control = curveControlPoint(
    canonicalSource,
    canonicalTarget,
    signedSlot
  )
  const target = clipTarget(control, rawTarget, targetRadius, edge)
  return {
    kind: 'quadratic',
    source,
    control,
    target,
    arrowFrom: control,
    label: quadraticPoint(source, control, target, 0.5)
  }
}

function clipTarget(
  source: ScreenPoint,
  target: ScreenPoint,
  radius: number,
  edge: RenderEdge
): ScreenPoint {
  if (!edge.directed || !edge.style.arrow.end || radius <= 0) return target
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy)
  return length === 0
    ? target
    : {
        x: target.x - (dx / length) * radius,
        y: target.y - (dy / length) * radius
      }
}

function curveControlPoint(
  source: ScreenPoint,
  target: ScreenPoint,
  slot: number
): ScreenPoint {
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy)
  const middle = midpoint(source, target)
  if (length === 0) return middle
  const offset = Math.min(44, length / 4) * slot
  return {
    x: middle.x - (dy / length) * offset,
    y: middle.y + (dx / length) * offset
  }
}

function midpoint(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function quadraticPoint(
  a: ScreenPoint,
  control: ScreenPoint,
  b: ScreenPoint,
  t: number
): ScreenPoint {
  const inverse = 1 - t
  return {
    x: inverse * inverse * a.x + 2 * inverse * t * control.x + t * t * b.x,
    y: inverse * inverse * a.y + 2 * inverse * t * control.y + t * t * b.y
  }
}

function circlePoint(
  center: ScreenPoint,
  radius: number,
  angle: number
): ScreenPoint {
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius
  }
}

function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
