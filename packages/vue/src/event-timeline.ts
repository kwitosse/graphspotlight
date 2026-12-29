import { defineComponent, h, type PropType } from 'vue'
import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions,
  type GraphEventTimelineSort,
  type GraphEventTimelineTexts
} from '@graphspotlight/event-timeline'
import type { GraphId } from '@graphspotlight/core'
import type { GraphTime } from '@graphspotlight/engine'

import { useControl, viewProp } from './explore.js'

// Vue components are not generic at runtime.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type EventOptions = GraphEventTimelineOptions<any, any>

/**
 * Imperative handle exposed through a template ref.
 *
 * @experimental
 */
export interface GraphEventTimelineExpose {
  /** The time in sight, or null while there are no events. */
  getRange(): readonly [number, number] | null
  setRange(range: readonly [GraphTime, GraphTime]): void
  /** Shows the time of all events. */
  showAll(): void
}

/**
 * The edges that have a time, for a place next to `Graph`: one row per node, and
 * each event as a line between the two rows that it connects. Many events close
 * together become one mark with a number, which opens when people zoom in. It
 * fills its parent. Works with every renderer.
 *
 * @experimental
 */
export const GraphEventTimeline = /* @__PURE__ */ defineComponent({
  name: 'GraphEventTimeline',
  props: {
    /** The view from the `ready` event of the graph. */
    ...viewProp,
    /**
     * When an edge happens: a moment, a span or a list of them. Defaults to the
     * field in `data` that holds a date in most edges.
     */
    edgeTime: { type: Function as PropType<EventOptions['edgeTime']> },
    /**
     * Puts rows with the same text under one heading. Defaults to the open
     * groups of the graph. `false` turns headings off.
     */
    groupBy: {
      type: [Function, Boolean] as PropType<EventOptions['groupBy']>,
      default: undefined
    },
    /** How the rows start. Defaults to `first`. */
    defaultSort: { type: String as PropType<GraphEventTimelineSort> },
    /** Nodes whose rows start on top and stay there. */
    defaultPinned: { type: Array as PropType<readonly GraphId[]> },
    /** The time in sight at the start. Defaults to all events. */
    defaultRange: {
      type: Array as unknown as PropType<EventOptions['defaultRange']>
    },
    /** Fades everything in the graph that does not happen in the time in sight. */
    fadeOutside: { type: Boolean, default: false },
    /** Text for a moment. */
    formatTime: { type: Function as PropType<EventOptions['formatTime']> },
    /** Translate the texts. */
    labels: { type: Object as PropType<GraphEventTimelineTexts> }
  },
  emits: {
    /** The time in sight. For dates, use `new Date(time)`. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    rangeChange: (_range: readonly [number, number]) => true,
    /** The nodes with a pinned row, for example to store them. */
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    pinnedChange: (_nodeIds: readonly GraphId[]) => true
  },
  setup(props, { emit, expose }) {
    const { host, current } = useControl<
      EventOptions,
      GraphEventTimelineHandle
    >(
      props,
      () => ({
        edgeTime: props.edgeTime,
        groupBy: props.groupBy,
        defaultSort: props.defaultSort,
        defaultPinned: props.defaultPinned,
        defaultRange: props.defaultRange,
        fadeOutside: props.fadeOutside,
        formatTime: props.formatTime,
        labels: props.labels,
        onRangeChange: (range) => emit('rangeChange', range),
        onPinnedChange: (nodeIds) => emit('pinnedChange', nodeIds)
      }),
      (engine, options, element) =>
        attachGraphEventTimeline(element, engine, options)
    )
    expose({
      getRange: () => current()?.getRange() ?? null,
      setRange: (range) => current()?.setRange(range),
      showAll: () => current()?.showAll()
    } satisfies GraphEventTimelineExpose)
    return () => h('div', { style: 'height:100%' }, h('div', { ref: host }))
  }
})
