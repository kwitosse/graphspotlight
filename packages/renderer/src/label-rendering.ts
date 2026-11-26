import type {
  RenderEdge,
  RenderLabel,
  RenderNode,
  RenderSnapshot
} from './contract.js'
import { displayDetailAllowsLabel } from './display-detail.js'
import {
  resolveEdgeGeometries,
  type EdgePathGeometry
} from './edge-geometry.js'
import {
  labelPriority,
  loopCenter,
  pathAnchorCandidates,
  placeLabelsWithGeometry,
  samplePath,
  type LabelPlacementOptions,
  type LabelPlacementContext,
  type LabelPlacementReport
} from './label-placement.js'
import {
  layoutLabelText,
  type LabelTextLayout,
  type LabelTextMetrics
} from './label-layout.js'
import { nodeExtent } from './node-shapes.js'
import { worldToScreen, screenToWorld, type ScreenPoint } from './viewport.js'

export interface RenderLabelLayoutOptions extends LabelPlacementOptions {
  readonly mode?: 'all' | 'automatic' | 'placement'
  readonly pickable?: boolean
}
export interface PositionedRenderLabel extends RenderLabel {
  /** Center of the complete measured block, including halo/backing padding. */
  readonly screenPoint: ScreenPoint
  readonly textLayout: LabelTextLayout
}
export interface RenderLabelLayouts {
  readonly labels: readonly PositionedRenderLabel[]
  readonly placementReport: LabelPlacementReport | null
}

const EMPTY_LABEL_LAYOUTS: RenderLabelLayouts = Object.freeze({
  labels: Object.freeze([]),
  placementReport: null
})

/** One measured label pipeline for Canvas, collision policy and vector export. */
export function resolveRenderLabelLayouts<NodeData, EdgeData>(
  snapshot: RenderSnapshot<NodeData, EdgeData>,
  measure: (text: string, label: RenderLabel) => LabelTextMetrics,
  options: RenderLabelLayoutOptions = {},
  geometries: ReadonlyMap<string, EdgePathGeometry> = resolveEdgeGeometries(
    snapshot
  ),
  context: LabelPlacementContext = {}
): RenderLabelLayouts {
  if (options.mode !== 'placement' && snapshot.labels.length === 0)
    return EMPTY_LABEL_LAYOUTS
  const nodes = new Map<string, RenderNode<NodeData>>()
  const edges = new Map<string, RenderEdge<EdgeData>>()
  for (const node of snapshot.nodes) nodes.set(node.key, node)
  for (const edge of snapshot.edges) edges.set(edge.key, edge)
  const layouts = new Map<RenderLabel, LabelTextLayout>()
  const layout = (label: RenderLabel) => {
    let result = layouts.get(label)
    if (!result) {
      result = layoutLabelText(label.text, label.style, (text) =>
        measure(text, label)
      )
      layouts.set(label, result)
    }
    return result
  }
  if (options.mode === 'placement') {
    const byId = new Map(snapshot.labels.map((label) => [label.id, label]))
    const fixedOffset = (label: RenderLabel) =>
      label.screenOffset !== undefined &&
      label.layoutCenter === undefined &&
      !(label.ownerType === 'edge' && label.pathAnchor !== undefined)
    const placementSnapshot = snapshot.labels.some(fixedOffset)
      ? {
          ...snapshot,
          labels: snapshot.labels.map((label) => {
            if (!fixedOffset(label) || !eligible(label, true)) return label
            return {
              ...label,
              layoutCenter: screenToWorld(
                snapshot.viewport,
                anchor(label, layout(label))
              )
            }
          })
        }
      : snapshot
    const report = placeLabelsWithGeometry(
      placementSnapshot,
      geometries,
      (label) => layout(byId.get(label.id) ?? label),
      options,
      context
    )
    return Object.freeze({
      labels: Object.freeze(
        report.placements
          .filter((item) => item.status === 'placed')
          .map((item) => {
            const label = byId.get(item.id)!
            return Object.freeze({
              ...label,
              screenPoint: item.screenCenter!,
              layoutCenter: item.worldCenter!,
              textLayout: layout(label)
            })
          })
      ),
      placementReport: report
    })
  }
  function eligible(label: RenderLabel, zoom: boolean): boolean {
    const owner =
      label.ownerType === 'node'
        ? nodes.get(label.ownerKey)
        : edges.get(label.ownerKey)
    if (
      !displayDetailAllowsLabel(snapshot, label) ||
      !label.style.visible ||
      !label.text ||
      (owner !== undefined &&
        (!owner.style.visible || owner.style.opacity <= 0)) ||
      (label.ownerType === 'edge' && options.showEdgeLabels === false)
    )
      return false
    return (
      !zoom ||
      labelPriority(label, snapshot.interaction) > 0 ||
      snapshot.viewport.zoom >=
        (label.ownerType === 'edge'
          ? (options.edgeMinZoom ?? 1)
          : (options.minZoom ?? 0.65))
    )
  }
  function anchor(label: RenderLabel, block: LabelTextLayout): ScreenPoint {
    if (
      label.screenOffset !== undefined &&
      (!Number.isFinite(label.screenOffset.x) ||
        !Number.isFinite(label.screenOffset.y))
    )
      throw new RangeError('Label screen offsets must be finite.')
    if (
      label.layoutCenter === undefined &&
      label.ownerType === 'edge' &&
      label.pathAnchor !== undefined
    ) {
      const geometry = geometries.get(label.ownerKey)
      const edge = edges.get(label.ownerKey)
      if (geometry !== undefined && edge !== undefined) {
        const preferred = pathAnchorCandidates(
          samplePath(geometry),
          block,
          (options.placementGap ?? 4) +
            (options.collisionPadding ?? 3) +
            edge.style.strokeWidth * 5,
          label.pathAnchor,
          undefined,
          loopCenter(geometry)
        )[0]
        if (preferred !== undefined) return preferred
      }
    }
    let point =
      label.layoutCenter !== undefined
        ? worldToScreen(snapshot.viewport, label.layoutCenter)
        : label.ownerType === 'edge'
          ? (geometries.get(label.ownerKey)?.label ??
            worldToScreen(snapshot.viewport, label.position))
          : worldToScreen(snapshot.viewport, label.position)
    if (label.ownerType === 'node' && label.layoutCenter === undefined) {
      const node = nodes.get(label.ownerKey)
      point = {
        x: point.x,
        y:
          point.y +
          (node ? nodeExtent(node).y : 0) * snapshot.viewport.zoom +
          Math.max(4, label.style.fontSize * 0.25) +
          block.nodeAnchorOffset
      }
    }
    if (label.layoutCenter === undefined && label.screenOffset !== undefined)
      point = {
        x: point.x + label.screenOffset.x,
        y: point.y + label.screenOffset.y
      }
    return point
  }
  const candidates = snapshot.labels
    .filter((label) => eligible(label, options.mode === 'automatic'))
    .map((label) => {
      const block = layout(label)
      const point = anchor(label, block)
      return Object.freeze({
        ...label,
        screenPoint: Object.freeze(point),
        textLayout: block
      })
    })
  if (options.mode !== 'automatic')
    return Object.freeze({
      labels: Object.freeze(candidates),
      placementReport: null
    })

  candidates.sort(
    (a, b) =>
      labelPriority(b, snapshot.interaction) -
      labelPriority(a, snapshot.interaction)
  )
  const occupied: Array<{
    left: number
    right: number
    top: number
    bottom: number
  }> = []
  const labels = candidates.filter((label) => {
    const padding = options.collisionPadding ?? 3
    const bounds = {
      left: label.screenPoint.x - label.textLayout.width / 2 - padding,
      right: label.screenPoint.x + label.textLayout.width / 2 + padding,
      top: label.screenPoint.y - label.textLayout.height / 2 - padding,
      bottom: label.screenPoint.y + label.textLayout.height / 2 + padding
    }
    if (
      labelPriority(label, snapshot.interaction) === 0 &&
      occupied.some(
        (other) =>
          bounds.left < other.right &&
          bounds.right > other.left &&
          bounds.top < other.bottom &&
          bounds.bottom > other.top
      )
    )
      return false
    occupied.push(bounds)
    return true
  })
  return Object.freeze({ labels: Object.freeze(labels), placementReport: null })
}

/** Conservative non-Canvas inspection provider; not exact font metrics. */
export function estimateLabelTextMetrics(
  text: string,
  label: RenderLabel
): LabelTextMetrics {
  const units = Array.from(text).reduce(
    (total, character) =>
      total + ((character.codePointAt(0) ?? 0) <= 0xff ? 0.65 : 1),
    0
  )
  return { width: units * label.style.fontSize }
}
