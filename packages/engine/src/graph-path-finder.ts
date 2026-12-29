import type { GraphEdge, GraphId, GraphSnapshot } from '@graphspotlight/core'

import type { GraphEngine } from './graph-engine.js'
import {
  createClearItems,
  setClearItems,
  visibleSource
} from './clear-items.js'
import { awaitsHostSize } from './engine-camera.js'
import {
  create,
  graphSurface,
  keepAttributes,
  moveCamera,
  nameCloseButton,
  nodeName,
  openItem,
  paintPanel,
  PANEL_STYLE,
  placeList,
  ROW_STYLE,
  rowHeight,
  selectItem,
  showItem,
  sizeCloseButton,
  type GraphItemControlOptions
} from './graph-items.js'
import type { GraphNeighborhoodDirection } from './graph-neighborhood.js'
import { attachSearch } from './graph-search.js'
import { groupMembers } from './grouped-view.js'
import { setViewPart } from './view-parts.js'

/** A way from one node to another. No node occurs twice. */
export interface GraphPath {
  /** From the start to the end. */
  readonly nodeIds: readonly GraphId[]
  /**
   * Edges side by side all belong to the path, or with `weight` those that weigh
   * the least.
   */
  readonly edgeIds: readonly GraphId[]
  /** Sum of the weights, or the number of steps without `weight`. */
  readonly weight: number
}

/** What connects more than two nodes. */
export interface GraphConnection {
  /** The chosen nodes and those between them. */
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  /** Sum of the weights, or the number of edges without `weight`. */
  readonly weight: number
  /** The chosen nodes in parts. A single part means that all are connected. */
  readonly parts: readonly (readonly GraphId[])[]
}

export interface GraphPathFinderChange {
  readonly sourceId: GraphId | null
  readonly targetId: GraphId | null
  /** The path in the graph, or null without one or with more than two nodes. */
  readonly path: GraphPath | null
  /** The nodes after the first two. Only there with more than two. */
  readonly moreIds?: readonly GraphId[]
  /** What connects them all. Only there with more than two nodes. */
  readonly connection?: GraphConnection | null
}

/** `connectNodes` of `@graphspotlight/analytics`, or a function like it. */
export type GraphConnectNodes<EdgeData = unknown> = (
  graph: GraphSnapshot<unknown, EdgeData>,
  nodeIds: readonly GraphId[],
  options: {
    readonly direction: GraphNeighborhoodDirection
    readonly weight?: (edge: GraphEdge<EdgeData>) => number
    /** Work to spend on the best answer. */
    readonly maxSteps: number
  }
) => {
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
  readonly totalWeight: number
  readonly parts: readonly (readonly GraphId[])[]
} | null

/** Why there is no path. */
export type GraphNoPathReason =
  /** Nothing connects the two. */
  | 'none'
  /** The shortest path has more than `maxSteps`. */
  | 'too-long'
  /** A path exists, but only against the direction of the edges. */
  | 'direction'
  /** A filter or something else hides a part of every path. */
  | 'hidden'

export interface GraphPathFinderTexts {
  /** Text of the button and heading of the panel. Defaults to `Find path`. */
  readonly title?: string
  /** Name of the first field. Defaults to `From`. */
  readonly from?: string
  /** Name of the second field. Defaults to `To`. */
  readonly to?: string
  /** Asks for a node. Defaults to `Click a node or type its name.` */
  readonly choose?: string
  readonly swap?: string
  /** Adds a field for one more node. Defaults to `Add a node`. */
  readonly add?: string
  /** Takes a field away. Defaults to `Remove`. */
  readonly remove?: string
  /** Heads the nodes that nobody chose. Defaults to `In between`. */
  readonly between?: string
  /** Tells which chosen nodes nothing connects with the first one. */
  readonly apart?: (first: string, others: readonly string[]) => string
  readonly close?: string
  readonly previous?: string
  readonly next?: string
  /** Defaults to `3 steps`. */
  readonly steps?: (count: number) => string
  /** Defaults to `Path 1 of 4`. */
  readonly position?: (position: number, count: number) => string
  /** Both fields name the same node or overlap. */
  readonly same?: string
  /** Tells that there is no path, and why. */
  readonly noPath?: (
    reason: GraphNoPathReason,
    from: string,
    to: string
  ) => string
  /** No matches in the fields. Defaults to `No results`. */
  readonly noResults?: string
  /** Marks a match that a filter hides. Defaults to `hidden`. */
  readonly hidden?: string
  /** Announces how many nodes match. Defaults to `3 results`. */
  readonly results?: (count: number) => string
}

export interface GraphPathFinderOptions<
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * The start. A new value opens the panel. People can choose another one, which
   * `onPathChange` reports. The ID of a closed group stands for its members.
   */
  readonly sourceId?: GraphId | null
  /** The end, like `sourceId`. */
  readonly targetId?: GraphId | null
  /** More nodes to connect with these two. Needs `connect`. */
  readonly moreIds?: readonly GraphId[]
  /**
   * Lets people choose more than two nodes. Pass `connectNodes` of
   * `@graphspotlight/analytics`. The panel then shows a small set of edges that
   * connects them all.
   */
  readonly connect?: GraphConnectNodes<EdgeData>
  /**
   * `out` follows the edges in their direction, `in` against it. Edges without a
   * direction count both ways. Defaults to `both`.
   */
  readonly direction?: GraphNeighborhoodDirection
  /**
   * What an edge costs, a number from 0. The first path is then the one with the
   * least sum instead of the fewest steps. Define it once instead of in every
   * render.
   */
  readonly weight?: (edge: GraphEdge<EdgeData>) => number
  /** Text for the sum of the weights, for example `12 ms`. */
  readonly formatWeight?: (weight: number) => string
  /** Most edges in a path. Defaults to no limit. */
  readonly maxSteps?: number
  /** Most paths to go through. Defaults to 10. */
  readonly maxPaths?: number
  /** Moves the camera to each path. Defaults to true. */
  readonly fitToView?: boolean
  /**
   * A press on a node of the path opens the closed groups around it. Off by
   * default: it then leads to the closed group. Needs groups that a `Graph`
   * component or `createGraphStructure` keeps.
   */
  readonly openGroups?: boolean
  /** Shows the panel from the start. */
  readonly defaultOpen?: boolean
  /** Translate the texts. */
  readonly labels?: GraphPathFinderTexts
  /** Reports the start, the end and the path in the graph after each change. */
  readonly onPathChange?: (change: GraphPathFinderChange) => void
  /** Receives an error of `weight`. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphPathFinderHandle<EdgeData = unknown> {
  /** Removes the control and the path from the graph. */
  (): void
  update(options: GraphPathFinderOptions<EdgeData>): void
  /** Opens the panel, for example from a menu entry. */
  open(ends?: {
    readonly sourceId?: GraphId | null
    readonly targetId?: GraphId | null
    readonly moreIds?: readonly GraphId[]
  }): void
  close(): void
}

/** What the history of the graph keeps of the path finder. */
export interface PathPart {
  readonly isOpen: boolean
  /** The source, the target and more nodes. */
  readonly ends: readonly (GraphId | null)[]
  /** The place of the path among its alternatives. */
  readonly index: number
}

/**
 * What other controls and the graph itself also use. A static import from the
 * panel would move these files into the first download of every graph.
 */
const TOOLS = {
  attachSearch,
  awaitsHostSize,
  create,
  createClearItems,
  graphSurface,
  groupMembers,
  moveCamera,
  nameCloseButton,
  nodeName,
  openItem,
  paintPanel,
  PANEL_STYLE,
  placeList,
  ROW_STYLE,
  rowHeight,
  selectItem,
  setClearItems,
  showItem,
  sizeCloseButton,
  visibleSource
}

/** What the panel needs from the control around it. */
export interface PathFinderHost<EdgeData> {
  readonly options: GraphPathFinderOptions<EdgeData>
  /** The panel corrects it when the data has fewer paths. */
  part: PathPart
  readonly button: HTMLElement
  readonly tools: typeof TOOLS
  change(next: Partial<PathPart>): void
  report(error: unknown): void
}

let panelModule: typeof import('./path-finder-panel.js') | undefined

/**
 * Turns an element into a button that finds the paths between two nodes. People
 * choose both by a click in the graph or by name. The graph fades everything
 * else, and they go through the alternatives. A path into a closed group leads
 * to that group. The panel and the search load when it first opens. Works with
 * every renderer.
 */
export function attachGraphPathFinder<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphPathFinderOptions<EdgeData> = {}
): GraphPathFinderHandle<EdgeData> {
  const state = engine['state']
  if (state.suspendFilters.has('path'))
    throw new Error('This graph already has a path finder.')
  validate(initialOptions)
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style'])
  const button = create(document, 'button')
  button.type = 'button'
  button.setAttribute('data-graphspotlight-bar', '')
  let active = true
  let panel:
    | ReturnType<typeof import('./path-finder-panel.js').createPathPanel>
    | undefined

  const endsOf = ({
    sourceId = null,
    targetId = null,
    moreIds = []
  }: GraphPathFinderOptions<EdgeData>): PathPart['ends'] => [
    sourceId,
    targetId,
    ...moreIds
  ]
  const isSet = (ends: PathPart['ends']) => ends.some((id) => id !== null)
  const host = {
    options: initialOptions,
    part: {
      isOpen:
        initialOptions.defaultOpen === true || isSet(endsOf(initialOptions)),
      ends: endsOf(initialOptions),
      index: 0
    } as PathPart,
    button,
    tools: TOOLS,
    change(next: Partial<PathPart>) {
      if (!active) return
      host.part = { ...host.part, ...next }
      draw()
    },
    report(error: unknown) {
      if (host.options.onError) host.options.onError(error)
      else throw error
    }
  }

  async function load(): Promise<void> {
    try {
      panelModule ??= await import('./path-finder-panel.js')
    } catch (error) {
      return host.report(error)
    }
    if (!active || panel) return
    panel = panelModule.createPathPanel(element, engine, host)
    panel.refresh()
  }

  let styled: unknown
  function draw(): void {
    const theme = engine.getTheme()
    if (styled !== theme) {
      styled = theme
      element.style.cssText = 'position:relative;width:max-content;'
      button.style.cssText = `${PANEL_STYLE}height:${rowHeight() + 2}px;min-height:0;margin:0;padding:0 10px;cursor:pointer;`
      paintPanel(button, theme)
    }
    button.textContent = host.options.labels?.title ?? 'Find path'
    button.setAttribute('aria-expanded', String(host.part.isOpen))
    if (panel) panel.refresh()
    else if (host.part.isOpen) void load()
  }

  button.addEventListener('click', () =>
    host.change({ isOpen: !host.part.isOpen })
  )
  element.append(button)
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') active = false
    else if (type === 'render:after' && engine.getTheme() !== styled) draw()
  })
  const removePart = setViewPart(engine, 'path', {
    read: () => host.part,
    write: (part) => host.change(part)
  })
  // A path only fades, so layouts have nothing to wait for.
  state.suspendFilters.set('path', () => {})
  draw()

  return Object.assign(
    () => {
      removePart()
      stopEvents()
      panel?.remove()
      active = false
      state.suspendFilters.delete('path')
      button.remove()
      restore()
    },
    {
      update(next: GraphPathFinderOptions<EdgeData>) {
        try {
          validate(next)
        } catch (error) {
          if (!next.onError) throw error
          next.onError(error)
          return
        }
        const before = endsOf(host.options)
        const ends = endsOf(next)
        host.options = next
        if (!active) return
        // What people chose stays until the app asks for something else.
        if (
          ends.length !== before.length ||
          ends.some((id, index) => id !== before[index])
        )
          host.change({
            ends,
            index: 0,
            isOpen: host.part.isOpen || isSet(ends)
          })
        else draw()
      },
      open({
        sourceId,
        targetId,
        moreIds
      }: Parameters<GraphPathFinderHandle['open']>[0] = {}) {
        const [source = null, target = null, ...more] = host.part.ends
        host.change({
          isOpen: true,
          ends: [
            sourceId === undefined ? source : sourceId,
            targetId === undefined ? target : targetId,
            ...(moreIds ?? more)
          ],
          index: 0
        })
      },
      close: () => host.change({ isOpen: false })
    }
  )
}

function validate({
  maxSteps = Infinity,
  maxPaths = 10
}: Pick<GraphPathFinderOptions, 'maxSteps' | 'maxPaths'>): void {
  for (const [name, value] of Object.entries({ maxSteps, maxPaths }))
    if (
      !(Number.isInteger(value) && value > 0) &&
      !(name === 'maxSteps' && value === Infinity)
    )
      throw new TypeError(
        `The option ${name} of a path finder must be a whole number from 1.`
      )
}
