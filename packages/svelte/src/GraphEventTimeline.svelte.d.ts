import type { Component } from 'svelte'
import type {
  GraphEventTimelineExports,
  GraphEventTimelineProps
} from './event-timeline-props.js'

/**
 * The edges that have a time, one row per node, for a place next to `Graph`.
 *
 * @experimental
 */
declare const GraphEventTimeline: Component<
  GraphEventTimelineProps,
  GraphEventTimelineExports
>
export default GraphEventTimeline
