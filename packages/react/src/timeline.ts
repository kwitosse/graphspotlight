import * as React from 'react'
import {
  attachGraphTimeline,
  type GraphTime,
  type GraphTimelineHandle,
  type GraphTimelineOptions
} from '@graphspotlight/engine'

import type { GraphRef } from './index.js'
import { graphViewInternals, useGraphView } from './view.js'

export interface GraphTimelineProps<
  NodeData = unknown,
  EdgeData = unknown
> extends Omit<GraphTimelineOptions<NodeData, EdgeData>, 'onError'> {
  /**
   * Only needed outside `Graph`: the view passed to `onReady`. The timeline
   * then stays where you put it.
   */
  readonly view?: GraphRef<NodeData, EdgeData> | null
  readonly className?: string
  readonly style?: React.CSSProperties
}

export interface GraphTimelineRef {
  /** Starts again from the beginning when the end is reached. */
  play(): void
  pause(): void
  isPlaying(): boolean
  /** Null while no item has a time. With `selectSpan`, the end of the span. */
  getTime(): number | null
  setTime(time: GraphTime): void
  /** Null without `selectSpan`, and while no item has a time. */
  getSpan(): readonly [number, number] | null
  /** Does nothing without `selectSpan`. */
  setSpan(span: readonly [GraphTime, GraphTime]): void
}

export type GraphTimelineComponent = <NodeData = unknown, EdgeData = unknown>(
  props: GraphTimelineProps<NodeData, EdgeData> &
    React.RefAttributes<GraphTimelineRef>
) => React.ReactElement | null

function GraphTimelineInner<NodeData, EdgeData>(
  {
    view: viewProp,
    className,
    style,
    ...options
  }: GraphTimelineProps<NodeData, EdgeData>,
  ref: React.ForwardedRef<GraphTimelineRef>
): React.ReactElement {
  const contextView = useGraphView<NodeData, EdgeData>()
  const view = viewProp ?? contextView
  const elementRef = React.useRef<HTMLDivElement | null>(null)
  const handleRef = React.useRef<GraphTimelineHandle<
    NodeData,
    EdgeData
  > | null>(null)
  const optionsRef = React.useRef(options)

  React.useImperativeHandle(
    ref,
    () => ({
      play: () => handleRef.current?.play(),
      pause: () => handleRef.current?.pause(),
      isPlaying: () => handleRef.current?.isPlaying() ?? false,
      getTime: () => handleRef.current?.getTime() ?? null,
      setTime: (time) => handleRef.current?.setTime(time),
      getSpan: () => handleRef.current?.getSpan() ?? null,
      setSpan: (span) => handleRef.current?.setSpan(span)
    }),
    []
  )

  const report = React.useCallback(
    (error: unknown) => {
      const internals = view && graphViewInternals.get(view)
      if (internals) internals.onError(error)
      else throw error
    },
    [view]
  )

  React.useEffect(() => {
    optionsRef.current = options
    handleRef.current?.update({ ...options, onError: report })
  })

  React.useEffect(() => {
    const engine = view?.getEngine()
    const element = elementRef.current
    if (!engine || !element) return undefined
    try {
      const handle = attachGraphTimeline(element, engine, {
        ...optionsRef.current,
        onError: report
      })
      handleRef.current = handle
      return () => {
        handleRef.current = null
        handle()
      }
    } catch (error) {
      report(error)
      return undefined
    }
  }, [view, report])

  return React.createElement(
    'div',
    {
      className,
      style: {
        ...(viewProp === undefined && {
          position: 'absolute',
          right: 12,
          bottom: 12,
          left: 12,
          // Above the layers of the renderer.
          zIndex: 100
        }),
        ...style
      }
    },
    // Hidden until the graph is there.
    React.createElement('div', { ref: elementRef, style: { display: 'none' } })
  )
}

/**
 * A slider with a play button that shows the graph as it was at one moment, or
 * during a span with `selectSpan`. Put it inside `Graph` and say when nodes or
 * edges exist. Nodes keep their places while others come and go. Works with
 * every renderer.
 */
export const GraphTimeline = /* @__PURE__ */ React.forwardRef(
  GraphTimelineInner
) as GraphTimelineComponent
