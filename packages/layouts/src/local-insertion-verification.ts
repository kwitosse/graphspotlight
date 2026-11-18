import {
  obstacleBounds,
  rectanglesOverlap,
  type MutableMeasuredNode
} from './no-overlap.js'

/** Fresh exhaustive affected-pair check, independent of search sweep/cached pairs. */
export async function verifyAffectedPairs(
  nodes: readonly MutableMeasuredNode[],
  affected: ReadonlySet<number>,
  consumePair: () => Promise<void>
): Promise<{
  count: number
  examples: readonly (readonly [number, number])[]
}> {
  const bounds = nodes.map(obstacleBounds),
    examples: Array<readonly [number, number]> = []
  let count = 0
  for (let a = 0; a < nodes.length; a++) {
    if (!affected.has(nodes[a].index)) continue
    for (let b = 0; b < nodes.length; b++) {
      if (
        a === b ||
        (affected.has(nodes[b].index) && nodes[b].index < nodes[a].index)
      )
        continue
      await consumePair()
      if (rectanglesOverlap(bounds[a], bounds[b])) {
        count++
        if (examples.length < 32)
          examples.push([
            Math.min(nodes[a].index, nodes[b].index),
            Math.max(nodes[a].index, nodes[b].index)
          ])
      }
    }
  }
  return { count, examples }
}
