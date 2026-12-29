import type { ScreenPoint } from '@graphspotlight/renderer'

/**
 * Finds the edge whose own content lies at a point, by engine. Only
 * `GraphEdgeContent` fills it, so its code is not in the first download.
 */
export const edgeContentPicks = new WeakMap<
  object,
  Set<(point: ScreenPoint) => string | null>
>()
