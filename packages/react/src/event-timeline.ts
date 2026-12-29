import * as React from 'react'
import {
  attachGraphEventTimeline,
  type GraphEventTimelineHandle,
  type GraphEventTimelineOptions
} from '@graphspotlight/event-timeline'
import type { GraphItemControlOptions, GraphTime } from '@graphspotlight/engine'

import { useControl } from './explore.js'
import type { GraphRef } from './index.js'

export interface GraphEventTimelineProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<
  GraphEventTimelineOptions<NodeData, EdgeData>,
  keyof GraphItemControlOptions | 'onError'
> {
  /** The view passed to `onReady` of the graph. Null until then. */
  readonly view: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  /** Fills its parent. Without a height there, it is about ten rows high. */
  readonly style?: React.CSSProperties
}

export interface GraphEventTimelineRef {
  /** The time in sight, or null while there are no events. */
  getRange(): readonly [number, number] | null
  setRange(range: readonly [GraphTime, GraphTime]): void
  /** Shows the time of all events. */
  showAll(): void
}

export type GraphEventTimelineComponent = <
  NodeData = unknown,
  EdgeData = unknown
>(
  props: GraphEventTimelineProps<NodeData, EdgeData> &
    React.RefAttributes<GraphEventTimelineRef>
) => React.ReactElement | null

function GraphEventTimelineInner<NodeData, EdgeData>(
  {
    view,
    className,
    style,
    ...options
  }: GraphEventTimelineProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphEventTimelineRef>
): React.ReactElement {
  const element = React.useRef<HTMLDivElement>(null)
  const handle = useControl<
    NodeData,
    EdgeData,
    GraphEventTimelineOptions<NodeData, EdgeData>,
    GraphEventTimelineHandle<NodeData, EdgeData>
  >(view, options, (engine, connected) =>
    attachGraphEventTimeline(element.current!, engine, connected)
  )
  React.useImperativeHandle(
    ref,
    () => ({
      getRange: () => handle.current?.getRange() ?? null,
      setRange: (range) => handle.current?.setRange(range),
      showAll: () => handle.current?.showAll()
    }),
    [handle]
  )
  return React.createElement(
    'div',
    { className, style: { height: '100%', ...style } },
    React.createElement('div', { ref: element })
  )
}

/**
 * The edges that have a time, for a place next to `Graph`: one row per node, and
 * each event as a line between the two rows that it connects. Many events close
 * together become one mark with a number, which opens when people zoom in. Both
 * views share the colors, the filters and the selection. Works with every
 * renderer.
 */
export const GraphEventTimeline = /* @__PURE__ */ React.forwardRef(
  GraphEventTimelineInner
) as GraphEventTimelineComponent
