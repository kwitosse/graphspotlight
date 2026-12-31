import type { GraphId, InternalGraphId, Point } from '@graphspotlight/core'
import type {
  LayoutGeometrySnapshot,
  LayoutInput,
  LayoutNodePosition
} from '@graphspotlight/layouts'

/** The parts of a graph that the automatic layout looks at. */
export interface GraphStructure {
  /** Equal for graphs that differ in nothing that this layout looks at. */
  readonly sum: number
  readonly nodes: LayoutInput['nodes']
  readonly edges: LayoutInput['edges']
  readonly geometry: LayoutGeometrySnapshot | undefined
}

/** What the automatic layout knows about the picture that a new graph replaced. */
export interface PreviousArrangement {
  readonly positions: ReadonlyMap<string, Point>
  readonly structure: GraphStructure | undefined
}

interface ArrangedNode {
  readonly id: GraphId
  readonly key: InternalGraphId
  readonly position: Point | null
}

/** The pictures before groups opened. */
export interface EarlierPictures {
  /** Whether the groups are closed again, and nothing else moved since. */
  canReturn(nodes: readonly { readonly key: string }[]): boolean
}

/** Remembers which nodes a layout placed in relation to each other. */
export class ArrangedNodes {
  /** The latest layout that ran because the application chose none. */
  automaticLayout: { structure?: GraphStructure } | undefined
  /** Set by the automatic layout once a group opened inside a picture. */
  earlier: EarlierPictures | undefined

  private readonly runs = new Map<string, number>()
  private run = 0
  private automatic: { readonly structure?: GraphStructure } | undefined
  private last: PreviousArrangement | undefined
  private respectsGroups = false
  private layoutName: string | undefined
  /** Where this layout and the user had left the nodes of a replaced graph. */
  private replaced: ReadonlyMap<string, Point> = new Map()

  record(
    nodes: readonly { readonly key: string }[],
    layout?: {
      readonly name: string
      readonly capabilities?: { readonly groups?: boolean }
    }
  ): void {
    this.run++
    this.layoutName = layout?.name
    this.replaced = new Map()
    this.respectsGroups =
      (layout !== undefined && layout === this.automaticLayout) ||
      layout?.capabilities?.groups === true
    this.automatic =
      layout === this.automaticLayout ? this.automaticLayout : undefined
    this.last = undefined
    for (const { key } of nodes) this.runs.set(key, this.run)
  }

  /**
   * True when separate layout runs placed these nodes, so they can overlap.
   * Nodes that no layout has placed do not count.
   */
  areMixed(nodes: readonly { readonly key: string }[]): boolean {
    let first: number | undefined
    for (const { key } of nodes) {
      const run = this.runs.get(key)
      if (run === undefined) continue
      first ??= run
      if (run !== first) return true
    }
    return false
  }

  /**
   * True when a layout has placed this closed group as one node since its
   * members got their places, so they no longer fit into the picture.
   */
  movedWithout(groupKey: string, memberKeys: readonly string[]): boolean {
    const run = this.runs.get(groupKey) ?? 0
    return memberKeys.some((key) => (this.runs.get(key) ?? run) < run)
  }

  /**
   * True when the layout that placed the nodes would have kept groups together,
   * so groups that appear only now call for another run.
   */
  get wouldArrangeGroups(): boolean {
    return this.respectsGroups && this.runs.size > 0
  }

  /**
   * Where the automatic layout and the user had left the nodes of the graph
   * before this one, until the next layout.
   */
  get previous(): PreviousArrangement | undefined {
    return this.last
  }

  /**
   * The picture that a run of this layout follows: the places of the nodes that
   * its last run arranged. Undefined when another layout ran last.
   */
  pictureBefore(
    layoutName: string,
    nodes: readonly ArrangedNode[]
  ): readonly LayoutNodePosition[] | undefined {
    return layoutName === this.layoutName ? this.arranged(nodes) : undefined
  }

  private arranged(nodes: readonly ArrangedNode[]): LayoutNodePosition[] {
    return nodes.flatMap(({ id, key, position }) => {
      const before = this.replaced.get(key)
      if (!before && !this.runs.has(key)) return []
      const place = position ?? before
      return place ? [{ id, key, position: place }] : []
    })
  }

  /**
   * Forgets the arrangement, because a new graph replaces the old one. The
   * automatic layout may have to arrange the new graph too, so its positions
   * are kept. A graph that never got a layout leaves older ones in place.
   */
  replace(nodes: readonly ArrangedNode[]): void {
    this.replaced = new Map(
      this.arranged(nodes).map(({ key, position }) => [key, position])
    )
    this.runs.clear()
    if (this.automatic)
      this.last = {
        positions: new Map(
          nodes.flatMap(({ key, position }) =>
            position ? [[key, position] as const] : []
          )
        ),
        structure: this.automatic.structure
      }
    this.automatic = undefined
  }

  /** Call this when a new graph brings its own positions. */
  forgetPrevious(): void {
    this.last = undefined
  }
}
