import type { GraphEdge, GraphNode } from '@graphspotlight/core'
import type {
  EdgeStyleInput,
  InteractionRenderState,
  NodeStyleInput,
  RenderEdge,
  RenderEdgeSource,
  RenderNode,
  ResolvedInteractionStyleSet,
  ResolvedTheme
} from '@graphspotlight/renderer'
import type { GraphNodeMeasurement } from './node-measurements.js'
import type { GraphViewProvenance } from './view.js'

type EdgeProvenance = NonNullable<RenderEdge['provenance']>
type ViewEdges = GraphViewProvenance['edges']
type SourceEdges = readonly GraphEdge[]

const emptyProvenance = new Map<string, EdgeProvenance>()

export class RenderRecordCache<N, E> {
  readonly nodes = new WeakMap<
    GraphNode<N>,
    {
      record: RenderNode<N>
      baseStyle: NodeStyleInput | undefined
      interaction: InteractionRenderState
      interactionStyles: ResolvedInteractionStyleSet
      theme: ResolvedTheme
      pinned: boolean
      measurement: Pick<GraphNodeMeasurement, 'width' | 'height'> | undefined
    }
  >()
  readonly edges = new WeakMap<
    GraphEdge<E>,
    {
      record: RenderEdge<E>
      baseStyle: EdgeStyleInput | undefined
      interaction: InteractionRenderState
      interactionStyles: ResolvedInteractionStyleSet
      theme: ResolvedTheme
      denseStep: number
    }
  >()

  private viewEdges: ViewEdges | undefined
  private sourceEdges: SourceEdges | undefined
  private originals: ReadonlyMap<string, RenderEdgeSource> | undefined
  private provenance: ReadonlyMap<string, EdgeProvenance> = emptyProvenance

  edgeProvenance(
    viewEdges: ViewEdges,
    readSourceEdges: () => SourceEdges
  ): ReadonlyMap<string, EdgeProvenance> {
    const hasAggregates =
      viewEdges === this.viewEdges
        ? this.provenance.size > 0
        : viewEdges.some((entry) => entry.kind === 'aggregate')
    const sourceEdges = hasAggregates ? readSourceEdges() : undefined
    if (viewEdges === this.viewEdges && sourceEdges === this.sourceEdges)
      return this.provenance

    if (!sourceEdges) {
      this.viewEdges = viewEdges
      this.sourceEdges = undefined
      this.originals = undefined
      this.provenance = emptyProvenance
      return this.provenance
    }

    let originals = this.originals
    if (
      originals === undefined ||
      (sourceEdges !== this.sourceEdges &&
        (originals.size !== sourceEdges.length ||
          !sourceEdges.every(({ id, key }) => originals?.get(key)?.id === id)))
    ) {
      originals = new Map(
        sourceEdges.map(({ id, key }) => [key, Object.freeze({ id, key })])
      )
    }

    // Grouped views can recreate provenance entries even when every
    // aggregate still contains exactly the same source IDs.
    const previous = this.provenance
    let count = 0
    let next: Map<string, EdgeProvenance> | undefined
    for (const entry of viewEdges) {
      if (entry.kind !== 'aggregate') continue
      count++
      const existing = previous.get(entry.visibleKey)
      const sourceKeys = entry.sourceEdgeKeys
      if (
        existing?.sourceEdges.length === sourceKeys.length &&
        existing.sourceEdges.every((edge, index) => {
          return (
            edge.key === sourceKeys[index] && edge === originals.get(edge.key)
          )
        })
      )
        continue
      const sourceEdges = sourceKeys.map((key) => {
        const source = originals.get(key)
        if (!source)
          throw new Error(
            'Visible edge provenance references a missing source edge.'
          )
        return source
      })
      next ??= new Map(previous)
      next.set(
        entry.visibleKey,
        Object.freeze({ sourceEdges: Object.freeze(sourceEdges) })
      )
    }
    if ((next ?? previous).size !== count) {
      const active = new Set(
        viewEdges.flatMap((entry) =>
          entry.kind === 'aggregate' ? [entry.visibleKey] : []
        )
      )
      next ??= new Map(previous)
      for (const key of next.keys()) {
        if (!active.has(key)) next.delete(key)
      }
    }
    this.viewEdges = viewEdges
    this.sourceEdges = sourceEdges
    this.originals = originals
    this.provenance = next ?? previous
    return this.provenance
  }
}
