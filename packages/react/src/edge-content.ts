import * as React from 'react'
import type {
  GraphEdgeContentItem,
  GraphEdgeContentOptions
} from '@graphspotlight/engine'
import {
  CARD_AREA_STYLE,
  CARD_LAYER_STYLE,
  createEdgeContentHost,
  type EdgeContentEntry,
  type EdgeContentHost
} from '@graphspotlight/engine/internal'

import { useControl } from './explore.js'
import type { GraphRef } from './index.js'

export interface GraphEdgeContentProps<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphEdgeContentOptions<EdgeData> {
  /** Your content for one edge, for example a button. */
  readonly children: (edge: GraphEdgeContentItem<EdgeData>) => React.ReactNode
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

const Content = React.memo(function Content<EdgeData>({
  host,
  entry,
  render
}: {
  readonly host: EdgeContentHost<EdgeData>
  readonly entry: EdgeContentEntry<EdgeData>
  readonly render: (edge: GraphEdgeContentItem<EdgeData>) => React.ReactNode
}) {
  const { key, edge } = entry
  const detach = React.useRef<(() => void) | null>(null)
  const ref = React.useCallback(
    (element: HTMLElement | null) => {
      detach.current?.()
      detach.current = element && host.attachItem(key, element)
    },
    [host, key]
  )
  return React.createElement('div', { ref }, render(edge))
}) as <EdgeData>(props: {
  readonly key: string
  readonly host: EdgeContentHost<EdgeData>
  readonly entry: EdgeContentEntry<EdgeData>
  readonly render: (edge: GraphEdgeContentItem<EdgeData>) => React.ReactNode
}) => React.ReactElement

/** The browser reads it once. Later the host writes to the elements itself. */
const setStyle = (style: string) => (element: HTMLElement | null) => {
  if (element) element.style.cssText = style
}
const setAreaStyle = setStyle(CARD_AREA_STYLE)

/**
 * Your own React content on edges, for example a button, a badge or a field. It
 * follows the line when the camera or a node moves. A click on it is a click on
 * the edge, except on its buttons, links and fields. Put it inside `Graph`, more
 * than once for content at several places of a line.
 *
 * The drawn name of an edge with content is hidden. Exported images do not
 * contain the content. Works with Canvas and WebGL.
 */
export function GraphEdgeContent<NodeData = unknown, EdgeData = unknown>({
  children,
  view,
  ...options
}: GraphEdgeContentProps<NodeData, EdgeData>): React.ReactElement {
  const layer = React.useRef<HTMLDivElement | null>(null)
  const [entries, setEntries] = React.useState<
    readonly EdgeContentEntry<EdgeData>[]
  >([])
  const [host] = React.useState(() =>
    createEdgeContentHost<EdgeData>(setEntries)
  )
  useControl<NodeData, EdgeData, GraphEdgeContentOptions<EdgeData>>(
    view,
    options,
    (engine, connected) =>
      host.connect(engine as never, layer.current!, connected)
  )
  const attachLayer = React.useCallback((element: HTMLDivElement | null) => {
    layer.current = element
    if (element) element.style.cssText = CARD_LAYER_STYLE
  }, [])
  return React.createElement(
    'div',
    { ref: setAreaStyle },
    React.createElement(
      'div',
      { ref: attachLayer },
      entries.map((entry) =>
        React.createElement(Content<EdgeData>, {
          key: entry.key,
          host,
          entry,
          render: children
        })
      )
    )
  )
}
