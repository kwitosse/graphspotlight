import * as React from 'react'
import {
  attachGraphTimeline,
  type GraphTimelineHandle,
  type GraphTimelineOptions
} from '@graphspotlight/engine'
import {
  idleTimeline,
  type ControlMethods
} from '@graphspotlight/engine/internal'

import {
  useElementControl,
  useMethods,
  type ElementProps,
  type Reports
} from './control.js'

export interface GraphTimelineProps<NodeData = unknown, EdgeData = unknown>
  extends
    ElementProps<NodeData, EdgeData>,
    Omit<GraphTimelineOptions<NodeData, EdgeData>, Reports> {}

/** What `ref` on a `GraphTimeline` gives. */
export type GraphTimelineRef = ControlMethods<GraphTimelineHandle>

export type GraphTimelineComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphTimelineProps<NodeData, EdgeData> &
    React.RefAttributes<GraphTimelineRef>
) => React.ReactElement | null

// Above the layers of the renderer.
const INSIDE: React.CSSProperties = {
  position: 'absolute',
  right: 12,
  bottom: 12,
  left: 12,
  zIndex: 100
}

/**
 * A slider with a play button that shows the graph as it was at one moment, or
 * during a span with `selectSpan`. Put it inside `Graph` and say when nodes or
 * edges exist. Nodes keep their places while others come and go. Works with
 * every renderer.
 */
export const GraphTimeline = /* @__PURE__ */ React.forwardRef(
  function GraphTimeline<NodeData, EdgeData>(
    props: GraphTimelineProps<NodeData, EdgeData>,
    ref: React.ForwardedRef<GraphTimelineRef>
  ) {
    const [element, handle] = useElementControl(
      props,
      attachGraphTimeline,
      props.view === undefined ? INSIDE : {}
    )
    useMethods(ref, idleTimeline, handle)
    return element
  }
) as GraphTimelineComponent
