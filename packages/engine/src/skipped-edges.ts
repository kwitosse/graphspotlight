import type { SkippedEdge } from '@graphspotlight/core'

import { warn } from './setup-warnings.js'

/**
 * Tells the app about each new list of skipped edges once, and with an empty
 * list when the next graph has none. Without a listener, the console names the
 * first one, so that edges never go missing unnoticed.
 */
export function createSkippedEdgeReport(): (
  skipped: readonly SkippedEdge[],
  listener: ((skipped: readonly SkippedEdge[]) => void) | undefined
) => void {
  let reported: readonly SkippedEdge[] = []
  return (skipped, listener) => {
    if (skipped === reported) return
    const isNews = skipped.length + reported.length > 0
    reported = skipped
    if (listener) {
      if (isNews) listener(skipped)
    } else if (skipped.length) warn((texts) => texts.warnSkippedEdges(skipped))
  }
}
