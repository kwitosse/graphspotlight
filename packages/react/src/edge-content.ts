import * as React from 'react'
import type {
  GraphEdgeContentItem,
  GraphEdgeContentOptions,
  GraphEdgeLineItem,
  GraphEdgeLineOptions
} from '@graphspotlight/engine'
import {
  CARD_AREA_STYLE,
  CARD_LAYER_STYLE,
  createEdgeContentHost,
  createEdgeLineHost,
  LINE_AREA_STYLE,
  LINE_LAYER_STYLE,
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

export interface GraphEdgeLineProps<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphEdgeLineOptions<EdgeData> {
  /** Your SVG elements for one edge, for example `<path d={edge.path} />`. */
  readonly children: (edge: GraphEdgeLineItem<EdgeData>) => React.ReactNode
  /** Only needed outside `Graph`: the view passed to `onReady`. */
  readonly view?: GraphRef<NodeData, EdgeData> | null
}

interface ContentProps<Item> {
  readonly tag: 'div' | 'g'
  readonly host: EdgeContentHost<unknown, Item>
  readonly entry: EdgeContentEntry<unknown, Item>
  readonly render: (edge: Item) => React.ReactNode
}

const Content = React.memo(function Content<Item>({
  tag,
  host,
  entry,
  render
}: ContentProps<Item>) {
  const { key, edge } = entry
  const detach = React.useRef<(() => void) | null>(null)
  const ref = React.useCallback(
    (element: HTMLElement | SVGGElement | null) => {
      detach.current?.()
      detach.current = element && host.attachItem(key, element)
    },
    [host, key]
  )
  return React.createElement(tag, { ref: ref as never }, render(edge))
}) as <Item>(
  props: ContentProps<Item> & { readonly key: string }
) => React.ReactElement

/** The browser reads it once. Later the host writes to the elements itself. */
const setStyle =
  (style: string) => (element: HTMLElement | SVGSVGElement | null) => {
    if (element) element.style.cssText = style
  }
const setAreaStyle = setStyle(CARD_AREA_STYLE)
const setLineAreaStyle = setStyle(LINE_AREA_STYLE)

/** The elements around the contents or the lines of all edges. */
function useContents<Item, Options extends GraphEdgeContentOptions<never>>(
  isLine: boolean,
  view: unknown,
  options: Options,
  render: (edge: Item) => React.ReactNode
): React.ReactElement {
  const layer = React.useRef<HTMLElement | null>(null)
  const [entries, setEntries] = React.useState<
    readonly EdgeContentEntry<unknown, Item>[]
  >([])
  const [host] = React.useState(
    () =>
      (isLine ? createEdgeLineHost : createEdgeContentHost)(
        setEntries as never
      ) as unknown as EdgeContentHost<unknown, Item>
  )
  useControl<unknown, unknown, Options>(
    view as never,
    options,
    (engine, connected) =>
      host.connect(engine as never, layer.current!, connected as never) as never
  )
  const attachLayer = React.useCallback(
    (element: HTMLElement | null) => {
      layer.current = element
      setStyle(isLine ? LINE_LAYER_STYLE : CARD_LAYER_STYLE)(element)
    },
    [isLine]
  )
  return React.createElement(
    'div',
    isLine
      ? { ref: setLineAreaStyle, 'aria-hidden': true }
      : { ref: setAreaStyle },
    React.createElement(
      isLine ? 'svg' : 'div',
      { ref: attachLayer as never },
      entries.map((entry) =>
        React.createElement(Content<Item>, {
          key: entry.key,
          tag: isLine ? 'g' : 'div',
          host,
          entry,
          render
        })
      )
    )
  )
}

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
  return useContents(
    false,
    view,
    options as GraphEdgeContentOptions<never>,
    children
  )
}

/**
 * Your own SVG elements as the lines of edges. Your function gets the `path` and
 * both ends. The lines lie below the nodes and follow them. Hovering, clicking
 * and the keyboard work as with drawn lines. Put it inside `Graph`, with
 * `GraphEdgeContent` next to it for HTML such as buttons.
 *
 * Exported images show ordinary lines instead. Works with Canvas and WebGL.
 */
export function GraphEdgeLine<NodeData = unknown, EdgeData = unknown>({
  children,
  view,
  ...options
}: GraphEdgeLineProps<NodeData, EdgeData>): React.ReactElement {
  return useContents(
    true,
    view,
    options as GraphEdgeContentOptions<never>,
    children
  )
}
