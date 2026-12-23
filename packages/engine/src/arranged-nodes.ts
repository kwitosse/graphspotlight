/** Remembers which nodes a layout placed in relation to each other. */
export class ArrangedNodes {
  private runs = new Map<string, number>()
  private run = 0

  record(nodes: readonly { readonly key: string }[]): void {
    this.run++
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

  clear(): void {
    this.runs.clear()
  }
}
