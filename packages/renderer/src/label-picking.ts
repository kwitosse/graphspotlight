import { rotatedLabelSize } from './label-placement.js'
import type { LabelPickResult, RenderSnapshot } from './contract.js'
import type { PositionedRenderLabel } from './label-rendering.js'
import { screenToWorld, type ScreenPoint } from './viewport.js'

/** Inspect only displayed measured blocks, in reverse actual draw order. */
export function pickRenderLabel<NodeData, EdgeData>(
  point: ScreenPoint,
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  labels: readonly PositionedRenderLabel[]
): LabelPickResult<NodeData, EdgeData> | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
  if (
    point.x < 0 ||
    point.y < 0 ||
    point.x > snapshot.viewport.width ||
    point.y > snapshot.viewport.height
  )
    return null
  for (let index = labels.length - 1; index >= 0; index--) {
    const item = labels[index]
    const angle = item.rotation ?? 0
    const dx = point.x - item.screenPoint.x,
      dy = point.y - item.screenPoint.y
    const cosine = angle ? Math.cos(angle) : 1
    const sine = angle ? Math.sin(angle) : 0
    const localX = dx * cosine + dy * sine
    const localY = -dx * sine + dy * cosine
    const outset = (item.backgroundBorderWidth ?? 0) / 2
    const tolerance = item.backgroundBorderWidth === undefined ? 0 : 1e-9
    if (
      Math.abs(localX) > item.textLayout.width / 2 + outset + tolerance ||
      Math.abs(localY) > item.textLayout.height / 2 + outset + tolerance
    )
      continue
    const extent = item.screenExtent ?? rotatedLabelSize(item.textLayout, angle)
    const left = item.screenPoint.x - extent.width / 2,
      right = item.screenPoint.x + extent.width / 2
    const top = item.screenPoint.y - extent.height / 2,
      bottom = item.screenPoint.y + extent.height / 2
    if (![localX, localY, left, right, top, bottom].every(Number.isFinite))
      continue
    const label = Object.freeze({
      ...item,
      position: Object.freeze({ ...item.position }),
      style: Object.freeze({ ...item.style }),
      ...(item.screenOffset === undefined
        ? {}
        : { screenOffset: Object.freeze({ ...item.screenOffset }) }),
      ...(item.layoutCenter === undefined
        ? {}
        : { layoutCenter: Object.freeze({ ...item.layoutCenter }) }),
      bounds: Object.freeze({ left, right, top, bottom }),
      screenCenter: Object.freeze({ ...item.screenPoint })
    })
    const base = {
      screenPoint: Object.freeze({ ...point }),
      worldPoint: Object.freeze(screenToWorld(snapshot.viewport, point)),
      distance: 0,
      label
    }
    if (item.ownerType === 'node') {
      const owner = snapshot.nodes.find(
        (node) =>
          node.key === item.ownerKey &&
          node.id === item.ownerId &&
          node.style.visible &&
          node.style.opacity > 0
      )
      if (owner)
        return Object.freeze({
          ...base,
          type: 'node',
          nodeId: owner.id,
          node: owner
        })
    } else {
      const owner = snapshot.edges.find(
        (edge) =>
          edge.key === item.ownerKey &&
          edge.id === item.ownerId &&
          edge.style.visible &&
          edge.style.opacity > 0
      )
      if (owner)
        return Object.freeze({
          ...base,
          type: 'edge',
          edgeId: owner.id,
          edge: owner
        })
    }
  }
  return null
}
