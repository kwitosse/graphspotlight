import type { ControlMethods } from '@graphspotlight/engine/internal'
import type {
  GraphEventTimelineHandle,
  GraphEventTimelineOptions
} from '@graphspotlight/event-timeline'
import type { ControlOptions, GraphControlProps } from './props.js'

/** @experimental */
export interface GraphEventTimelineProps
  extends
    GraphControlProps,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- An app uses its own records.
    ControlOptions<GraphEventTimelineOptions<any, any>> {
  readonly class?: string
  /** Fills its parent. Without a height there, it is about ten rows high. */
  readonly style?: string
}

/**
 * What `bind:this` on a `GraphEventTimeline` gives.
 *
 * @experimental
 */
export type GraphEventTimelineExports = ControlMethods<GraphEventTimelineHandle>
