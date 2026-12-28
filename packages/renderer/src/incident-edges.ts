const incidence = new WeakMap<
  Int32Array,
  { readonly starts: Uint32Array; readonly edges: Uint32Array }
>()

/**
 * Adds the places of all edges at a node.
 *
 * @hidden
 */
export function addIncidentEdges(
  ends: Int32Array,
  nodeCount: number,
  node: number,
  result: Set<number>
): void {
  let known = incidence.get(ends)
  if (!known) {
    const starts = new Uint32Array(nodeCount + 1)
    for (const end of ends) if (end < nodeCount) starts[end]++
    let sum = 0
    for (let i = 0; i <= nodeCount; i++) starts[i] = sum += starts[i]
    const edges = new Uint32Array(sum)
    for (let i = ends.length - 1; i >= 0; i--)
      if (ends[i] < nodeCount) edges[--starts[ends[i]]] = i >>> 1
    incidence.set(ends, (known = { starts, edges }))
  }
  for (let i = known.starts[node]; i < known.starts[node + 1]; i++)
    result.add(known.edges[i])
}
