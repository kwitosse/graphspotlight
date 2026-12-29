import type { RenderNode } from './contract.js'

/** Cards stay in the document, because putting them back costs most of a move. */
const KEEP_UP_TO = 1_000
/** At rest, cards around the visible area come before somebody goes there. */
const AHEAD_UP_TO = 1_000
/** How far those reach, in widths and heights of the view from its middle. */
const AHEAD_VIEWS = 3
/** New cards in one frame while the camera moves. */
const MOVING_STEP = 4
/** Cards that come or go at once after that. */
const RESTING_STEP = 16

/**
 * The nodes whose cards belong into the document now, in the order of `own`, and
 * whether nothing is left for later steps. While only the camera moves, new cards
 * come a few at a time, nearest to the middle first. Old ones stay until there
 * are too many.
 */
export function nextCards<N extends RenderNode>(
  own: readonly N[],
  /** Those in view. */
  wanted: ReadonlySet<N>,
  {
    isMounted,
    distance,
    isResting,
    isSameGraph,
    aheadStep
  }: {
    readonly isMounted: (node: N) => boolean
    /** From the middle, as a share of the view. */
    readonly distance: (node: N) => number
    readonly isResting: boolean
    readonly isSameGraph: boolean
    /** New cards outside of the view in one step at rest. */
    readonly aheadStep: number
  }
): { readonly shown: readonly N[]; readonly isDone: boolean } {
  const nearest = (nodes: N[], count: number) => {
    if (nodes.length <= count) return nodes
    const away = new Map(nodes.map((node) => [node, distance(node)]))
    return nodes.sort((a, b) => away.get(a)! - away.get(b)!).slice(0, count)
  }
  const mounted = own.filter(isMounted)
  if (mounted.length === own.length && own.length <= KEEP_UP_TO)
    return { shown: own, isDone: true }
  const shown = new Set(mounted)
  const missing = [...wanted].filter((node) => !shown.has(node))
  const coming = nearest(
    missing,
    // After a jump, most of the view would be empty.
    !isSameGraph || missing.length > wanted.size / 2
      ? Infinity
      : isResting
        ? RESTING_STEP
        : MOVING_STEP
  )
  for (const node of coming) shown.add(node)
  let isDone = coming.length === missing.length

  const others = mounted.filter((node) => !wanted.has(node))
  const surplus = Math.min(
    others.length,
    wanted.size + others.length - KEEP_UP_TO
  )
  if (surplus > 0) {
    const leaving = isResting ? Math.min(surplus, RESTING_STEP) : 0
    const kept = new Set(nearest(others, others.length - leaving))
    for (const node of others) if (!kept.has(node)) shown.delete(node)
    isDone &&= leaving === surplus
  }

  const free = AHEAD_UP_TO - shown.size
  if (isDone && free > 0 && aheadStep > 0) {
    const ahead = own.filter(
      (node) => !shown.has(node) && distance(node) < AHEAD_VIEWS
    )
    const count = isResting ? Math.min(free, aheadStep) : 0
    for (const node of nearest(ahead, count)) shown.add(node)
    isDone = Math.min(free, ahead.length) <= count
  }
  return { shown: own.filter((node) => shown.has(node)), isDone }
}
