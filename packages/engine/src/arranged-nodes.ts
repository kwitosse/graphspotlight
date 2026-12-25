import type { Point } from '@graphspotlight/core'

/** What the automatic layout knows about the picture that a new graph replaced. */
export interface PreviousArrangement {
  readonly positions: ReadonlyMap<string, Point>
  /** Equal for graphs that differ in nothing that this layout looks at. */
  readonly structure: number | undefined
}

/** Remembers which nodes a layout placed in relation to each other. */
export class ArrangedNodes {
  /** The latest layout that ran because the application chose none. */
  automaticLayout: { structure?: number } | undefined

  private runs = new Map<string, number>()
  private run = 0
  private automatic: { readonly structure?: number } | undefined
  private last: PreviousArrangement | undefined
  private respectsGroups = false

  record(
    nodes: readonly { readonly key: string }[],
    layout?: { readonly capabilities?: { readonly groups?: boolean } }
  ): void {
    this.run++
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
   * Forgets the arrangement, because a new graph replaces the old one. The
   * automatic layout may have to arrange the new graph too, so its positions
   * are kept. A graph that never got a layout leaves older ones in place.
   */
  replace(
    nodes: readonly { readonly key: string; readonly position: Point | null }[]
  ): void {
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
