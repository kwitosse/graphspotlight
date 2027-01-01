import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions
} from '@graphspotlight/event-timeline'
import type { ControlMethods } from '@graphspotlight/engine/internal'

import { besideGraph, defineControl, type Any } from './control.js'

/** @experimental */
export type GraphEventTimelineExpose = ControlMethods<GraphEventTimelineHandle>

/**
 * The edges that have a time, for a place next to `Graph`: one row per node, and
 * each event as a line between the two rows that it connects. Many events close
 * together become one mark with a number, which opens when people zoom in. It
 * fills its parent. Works with every renderer.
 *
 * @experimental
 */
export const GraphEventTimeline = /* @__PURE__ */ defineControl<
  GraphEventTimelineOptions<Any, Any>,
  object,
  GraphEventTimelineExpose
>({
  name: 'GraphEventTimeline',
  idle: { getRange: () => null, setRange() {}, showAll() {} },
  attach: attachGraphEventTimeline,
  options: {
    edgeTime: Function,
    groupBy: [Function, Boolean],
    defaultSort: String,
    defaultPinned: Array,
    defaultRange: Array,
    fadeOutside: Boolean,
    formatTime: Function,
    labels: Object,
    onRangeChange: 'event',
    onPinnedChange: 'event'
  },
  view: besideGraph
})
