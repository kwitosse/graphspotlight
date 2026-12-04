import type { GraphAttributes } from '@graphspotlight/core'
import {
  CanvasGraphRenderer,
  freezeRenderSnapshot,
  type GraphRenderFrame,
  type RenderSnapshot,
  type ScreenPoint
} from '@graphspotlight/renderer'

export const rankKey = 'example:paintRank'

function rank(item: { readonly attributes: Readonly<GraphAttributes> }) {
  const value = item.attributes[rankKey]
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : 0
}

function order<Item extends { readonly attributes: Readonly<GraphAttributes> }>(
  items: readonly Item[]
): readonly Item[] {
  return items.some((item) => rank(item) !== 0)
    ? [...items].sort((a, b) => rank(a) - rank(b))
    : items
}

/** Application-only pilot. The source store and renderer layers keep their order. */
export class RankedCanvasRenderer extends CanvasGraphRenderer {
  private readonly projections = new WeakMap<RenderSnapshot, RenderSnapshot>()

  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(this.project(snapshot), frame)
  }

  override pick(point: ScreenPoint, snapshot?: RenderSnapshot) {
    return super.pick(point, snapshot && this.project(snapshot))
  }

  private project(snapshot: RenderSnapshot) {
    const cached = this.projections.get(snapshot)
    if (cached) return cached
    const nodes = order(snapshot.nodes)
    const edges = order(snapshot.edges)
    const projected =
      nodes === snapshot.nodes && edges === snapshot.edges
        ? snapshot
        : freezeRenderSnapshot({ ...snapshot, nodes, edges })
    this.projections.set(snapshot, projected)
    this.projections.set(projected, projected)
    return projected
  }
}
