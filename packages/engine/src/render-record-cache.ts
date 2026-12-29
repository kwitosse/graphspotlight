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

/** What a style came from. Most items of a graph have it in common. */
export type RecordLook = readonly [
  baseStyle: NodeStyleInput | EdgeStyleInput | undefined,
  interaction: InteractionRenderState,
  interactionStyles: ResolvedInteractionStyleSet,
  theme: ResolvedTheme,
  denseStep: number
]

export const sameLook = (a: RecordLook | undefined, b: RecordLook): boolean =>
  a === b || (a !== undefined && a.every((part, index) => part === b[index]))

interface CachedRecord<Record> {
  readonly record: Record
  readonly look: RecordLook
  readonly pinned?: boolean
  readonly measurement?:
    Pick<GraphNodeMeasurement, 'width' | 'height'> | undefined
}

/** From this many items on, a weak map takes more time and memory than lists. */
const MIN_LISTED = 1_000

/** The last record of each item. */
class RecordCache<Item extends { readonly index: number }, Record> {
  private readonly others = new WeakMap<Item, CachedRecord<Record>>()
  /** The items of a large graph with their records, by `index`. */
  private items: (Item | undefined)[] = []
  private records: Record[] = []
  private looks: RecordLook[] = []
  private listing = false

  /** Call this before all items of a view get their records. */
  begin(count: number, isSource: boolean): void {
    // Items that only a view has can share an `index` with those of the data.
    this.listing = isSource && count >= MIN_LISTED
    // A group that opens or closes leaves most records as they are.
    const { length } = this.items
    if (!isSource || (length > 0 && length <= count * 2)) return
    // Lists that grow item by item end up with room for half as many more.
    const size = this.listing ? count : 0
    this.items = new Array(size)
    this.records = new Array(size)
    this.looks = new Array(size)
  }

  get(item: Item): CachedRecord<Record> | undefined {
    const { index } = item
    return this.items[index] === item
      ? { record: this.records[index], look: this.looks[index] }
      : this.others.get(item)
  }

  set(
    item: Item,
    record: Record,
    look: RecordLook,
    pinned = false,
    measurement?: CachedRecord<Record>['measurement']
  ): void {
    const { index } = item
    const listed = this.listing && !pinned && !measurement
    if (listed) {
      this.records[index] = record
      this.looks[index] = look
    } else this.others.set(item, { record, look, pinned, measurement })
    if (listed || this.items[index] === item)
      this.items[index] = listed ? item : undefined
  }
}

export class RenderRecordCache<N, E> {
  readonly nodes = new RecordCache<GraphNode<N>, RenderNode<N>>()
  readonly edges = new RecordCache<GraphEdge<E>, RenderEdge<E>>()
  private look: RecordLook | undefined
  private size: RenderNode['size'] | undefined

  /** The same object as for the item before, if nothing differs. */
  lookOf(...look: RecordLook): RecordLook {
    return sameLook(this.look, look) ? this.look! : (this.look = look)
  }

  /** The size of a round node, the same object as for the one before. */
  sizeOf(radius: number): RenderNode['size'] {
    const width = radius * 2
    return this.size?.width === width
      ? this.size
      : (this.size = Object.freeze({ width, height: width }))
  }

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
