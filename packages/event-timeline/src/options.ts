import type { GraphEdge, GraphId, GraphNode } from '@graphspotlight/core'
import type {
  GraphItemControlOptions,
  GraphItemTime,
  GraphTime
} from '@graphspotlight/engine'

import type { GraphEventTimelineSort } from './rows.js'

export interface GraphEventTimelineTexts {
  /** Accessible name of the whole timeline. Defaults to `Event timeline`. */
  readonly timeline?: string
  /** Accessible name of the column with the nodes. Defaults to `Rows`. */
  readonly rows?: string
  /** Accessible name of the area with the events. Defaults to `Events`. */
  readonly events?: string
  /** Defaults to `12 events`. */
  readonly count?: (events: number) => string
  /** Defaults to `Sort rows`. */
  readonly sort?: string
  /** Defaults to `First event`. */
  readonly sortFirst?: string
  /** Defaults to `Latest event`. */
  readonly sortLast?: string
  /** Defaults to `Name`. */
  readonly sortName?: string
  /** Defaults to `Most events`. */
  readonly sortEvents?: string
  readonly zoomIn?: string
  readonly zoomOut?: string
  /** Defaults to `Show all`. */
  readonly showAll?: string
  /** Name of the button that keeps a row on top. Defaults to `Pin Anna`. */
  readonly pin?: (name: string) => string
  /** Names of the two handles below. Default to `Start` and `End`. */
  readonly start?: string
  readonly end?: string
  /** Stands in for the rows. Defaults to `No events to show`. */
  readonly empty?: string
}

export interface GraphEventTimelineOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * When an edge happens: a moment, a span such as `{ from, to }`, or a list of
   * them. An edge without a time is left out. Defaults to the field in `data`
   * that holds a date in most edges.
   */
  readonly edgeTime?: (edge: GraphEdge<EdgeData>) => GraphItemTime
  /**
   * Puts rows with the same text under one heading, which people can close.
   * Defaults to the open groups of the graph. `false` turns headings off.
   */
  readonly groupBy?:
    false | ((node: GraphNode<NodeData>) => string | null | undefined)
  /** How the rows start. People can change it. Defaults to `first`. */
  readonly defaultSort?: GraphEventTimelineSort
  /** Nodes whose rows start on top and stay there while people scroll. */
  readonly defaultPinned?: readonly GraphId[]
  /** The time in sight at the start. Defaults to all events. */
  readonly defaultRange?: readonly [GraphTime, GraphTime]
  /**
   * Fades everything in the graph that does not happen in the time in sight.
   * Off by default.
   */
  readonly fadeOutside?: boolean
  /** Text for a moment, such as `(year) => 'Season ' + year`. */
  readonly formatTime?: (time: number) => string
  /** Translate the texts. */
  readonly labels?: GraphEventTimelineTexts
  /** Reports the time in sight. For dates, use `new Date(time)`. */
  readonly onRangeChange?: (range: readonly [number, number]) => void
  /** Reports the nodes with a pinned row, for example to store them. */
  readonly onPinnedChange?: (nodeIds: readonly GraphId[]) => void
  /** Receives an error of `edgeTime` or `groupBy`. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphEventTimelineHandle<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Removes the timeline and gives the element back as it was. */
  (): void
  update(options: GraphEventTimelineOptions<NodeData, EdgeData>): void
  /** The time in sight, or null while there are no events. */
  getRange(): readonly [number, number] | null
  setRange(range: readonly [GraphTime, GraphTime]): void
  /** Shows the time of all events. */
  showAll(): void
}
