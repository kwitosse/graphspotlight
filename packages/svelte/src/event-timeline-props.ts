import type { GraphId } from '@graphspotlight/core'
import type {
  GraphEngine,
  GraphItemControlOptions,
  GraphTime
} from '@graphspotlight/engine'
import type { GraphEventTimelineOptions } from '@graphspotlight/event-timeline'

/* eslint-disable @typescript-eslint/no-explicit-any -- An app uses its own records. */

/** @experimental */
export interface GraphEventTimelineProps extends Omit<
  GraphEventTimelineOptions<any, any>,
  keyof GraphItemControlOptions | 'onRangeChange' | 'onPinnedChange' | 'onError'
> {
  /** The engine passed to `onready` of the graph. */
  readonly engine?: GraphEngine<any, any> | null
  readonly class?: string
  /** Fills its parent. Without a height there, it is about ten rows high. */
  readonly style?: string
  /** The time in sight. For dates, use `new Date(time)`. */
  readonly onrangeChange?: (range: readonly [number, number]) => void
  /** The nodes with a pinned row, for example to store them. */
  readonly onpinnedChange?: (nodeIds: readonly GraphId[]) => void
}

/**
 * What `bind:this` on a `GraphEventTimeline` gives.
 *
 * @experimental
 */
export interface GraphEventTimelineExports {
  /** The time in sight, or null while there are no events. */
  getRange(): readonly [number, number] | null
  setRange(range: readonly [GraphTime, GraphTime]): void
  /** Shows the time of all events. */
  showAll(): void
}
