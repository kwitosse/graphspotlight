import * as React from 'react'
import type { ControlMethods } from '@graphspotlight/engine/internal'
import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions
} from '@graphspotlight/event-timeline'

import { useElementControl, useMethods, type Reports } from './control.js'
import type { GraphRef } from './index.js'

export interface GraphEventTimelineProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphEventTimelineOptions<NodeData, EdgeData>, Reports> {
  /** The view passed to `onReady` of the graph. Null until then. */
  readonly view: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  /** Fills its parent. Without a height there, it is about ten rows high. */
  readonly style?: React.CSSProperties
}

/** What `ref` on a `GraphEventTimeline` gives. */
export type GraphEventTimelineRef = ControlMethods<GraphEventTimelineHandle>

export type GraphEventTimelineComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphEventTimelineProps<NodeData, EdgeData> &
    React.RefAttributes<GraphEventTimelineRef>
) => React.ReactElement | null

const IDLE: GraphEventTimelineRef = {
  getRange: () => null,
  setRange() {},
  showAll() {}
}

/**
 * The edges that have a time, for a place next to `Graph`: one row per node, and
 * each event as a line between the two rows that it connects. Many events close
 * together become one mark with a number, which opens when people zoom in. Both
 * views share the colors, the filters and the selection. Works with every
 * renderer.
 */
export const GraphEventTimeline = /* @__PURE__ */ React.forwardRef(
  function GraphEventTimeline<NodeData, EdgeData>(
    props: GraphEventTimelineProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphEventTimelineRef>
  ) {
    const [element, handle] = useElementControl(
      props,
      attachGraphEventTimeline,
      { height: '100%' }
    )
    useMethods(ref, IDLE, handle)
    return element
  }
) as GraphEventTimelineComponent
