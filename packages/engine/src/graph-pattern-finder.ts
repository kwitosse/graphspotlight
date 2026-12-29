import type {
  GraphEdge,
  GraphId,
  GraphNode,
  GraphSnapshot
} from '@graphspotlight/core'
import { worldToScreen } from '@graphspotlight/renderer'

import {
  createClearItems,
  cutGraph,
  readClearKeys,
  setClearItems
} from './clear-items.js'
import { awaitsHostSize } from './engine-camera.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  dataFields,
  fieldName,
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
import type { GraphStyleValue } from './graph-style-picker.js'
import { setViewPart } from './view-parts.js'

/** The pattern that a pattern finder makes from some nodes. */
export interface GraphSearchedPattern<NodeData = unknown, EdgeData = unknown> {
  readonly nodes: readonly {
    readonly id: string
    readonly where?: (node: GraphNode<NodeData>) => boolean
  }[]
  readonly edges: readonly {
    readonly source: string
    readonly target: string
    /** `false` also takes edges from the target to the source. */
    readonly directed: boolean
    readonly where?: (edge: GraphEdge<EdgeData>) => boolean
  }[]
}

/** A place in the graph that fits. */
export interface GraphPatternMatch {
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
}

/** The answer of a search. */
export interface GraphFoundPattern {
  readonly matches: readonly GraphPatternMatch[]
  /**
   * `complete`: these are all places. `matches`: there are more than
   * `maxMatches`. `steps`: the search gave up early, and there can be more.
   */
  readonly status: 'complete' | 'matches' | 'steps'
}

interface SearchOptions {
  readonly maxMatches: number
  readonly signal: AbortSignal
}

/**
 * `findPatternInSlices` of `@graphspotlight/analytics`, or a function like it.
 * The graph has only what filters leave visible.
 */
export type GraphFindPattern<NodeData = unknown, EdgeData = unknown> = (
  graph: GraphSnapshot<NodeData, EdgeData>,
  pattern: GraphSearchedPattern<NodeData, EdgeData>,
  options: SearchOptions
) => GraphFoundPattern | Promise<GraphFoundPattern>

/** A shape that people can search for without choosing nodes first. */
export interface GraphPatternShape<NodeData = unknown, EdgeData = unknown> {
  readonly id: string
  /** A short name in the plural, such as `Triangles`. */
  readonly label: string
  /** One sentence that says what the search finds. */
  readonly meaning?: string
  readonly run: (
    graph: GraphSnapshot<NodeData, EdgeData>,
    options: SearchOptions
  ) => GraphFoundPattern | Promise<GraphFoundPattern>
}

/**
 * Something in your data that has to be equal in every place. The fields of a
 * `GraphStylePicker` fit as well.
 */
export interface GraphPatternField<NodeData = unknown, EdgeData = unknown> {
  /** Name next to the checkbox, such as `Type`. */
  readonly label: string
  /** Names the field in `defaultFields`. Defaults to the label. */
  readonly id?: string
  /** The value of a node. A node without a value fits everywhere. */
  readonly nodeValue?: (node: GraphNode<NodeData>) => GraphStyleValue
  /** The value of an edge. */
  readonly edgeValue?: (edge: GraphEdge<EdgeData>) => GraphStyleValue
  /** Text for a value. */
  readonly formatValue?: (value: string | number | null) => string
}

/** What a pattern finder shows. */
export interface GraphPatternFinderChange {
  /** The nodes that others are compared with, or null. */
  readonly nodeIds: readonly GraphId[] | null
  /** The shape that a person chose, or null. */
  readonly shapeId: string | null
  /** The places, those that a person started from first. */
  readonly matches: readonly GraphPatternMatch[]
  /** `complete` means that these are all places. */
  readonly status: GraphFoundPattern['status']
  /** The place that a person looks at, or null while all of them show. */
  readonly index: number | null
}

/** What to search for: more places like these nodes, or a shape. */
export type GraphPatternFinderTarget =
  | {
      readonly nodeIds: readonly GraphId[]
      /** Defaults to all edges between the nodes. */
      readonly edgeIds?: readonly GraphId[]
    }
  | { readonly shapeId: string }

export interface GraphPatternFinderTexts {
  /** Text of the button and heading of the panel. Defaults to `Find pattern`. */
  readonly title?: string
  /** Starts from the selected nodes. Defaults to `Find more like this`. */
  readonly more?: string
  /** Tells what to select first. */
  readonly choose?: string
  /** Nothing connects the selected nodes. */
  readonly apart?: string
  /** Too many nodes are selected. */
  readonly tooMany?: (most: number) => string
  /** Heads the shapes. Defaults to `Or find a shape`. */
  readonly shapes?: string
  /** Heads the fields. Defaults to `Same in every place`. */
  readonly same?: string
  /** Name of a field of edges. Defaults to `Edge type`. */
  readonly edgeField?: (field: string) => string
  /** The edges must have the same direction. Defaults to `Edge direction`. */
  readonly direction?: string
  readonly searching?: string
  readonly failed?: string
  /**
   * How many places there are. `isMore` tells that a person started from one more
   * place, `isAll` that no other is missing.
   */
  readonly found?: (count: number, isMore: boolean, isAll: boolean) => string
  /** Defaults to `Place 1 of 4`. */
  readonly position?: (position: number, count: number) => string
  /** Goes back to all places. Defaults to `Show all 4 places`. */
  readonly all?: (count: number) => string
  readonly previous?: string
  readonly next?: string
  readonly close?: string
}

export interface GraphPatternFinderOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * Finds the places. Pass `findPatternInSlices` of `@graphspotlight/analytics`.
   */
  readonly find: GraphFindPattern<NodeData, EdgeData>
  /**
   * Shapes that people can search for, for example `createTriangleSearch()` of
   * `@graphspotlight/analytics`.
   */
  readonly shapes?: readonly GraphPatternShape<NodeData, EdgeData>[]
  /** What can have to be equal. Defaults to the fields in your data. */
  readonly fields?: readonly GraphPatternField<NodeData, EdgeData>[]
  /**
   * IDs of the fields that have to be equal at first. A field in the data has its
   * name as ID, and `edge:` in front for edges. Defaults to the kind of the nodes
   * and edges, when the data has one.
   */
  readonly defaultFields?: readonly string[]
  /** Most places to find. Defaults to 1000. */
  readonly maxMatches?: number
  /** Moves the camera to places outside of the view. Defaults to true. */
  readonly fitToView?: boolean
  /**
   * A press on a node of a place opens the closed groups around it. Off by
   * default: it then leads to the closed group. Needs groups that a `Graph`
   * component or `createGraphStructure` keeps.
   */
  readonly openGroups?: boolean
  /** Shows the panel from the start. */
  readonly defaultOpen?: boolean
  /** Translate the texts. */
  readonly labels?: GraphPatternFinderTexts
  /** Reports what the panel shows after each change, or null without a search. */
  readonly onMatchChange?: (change: GraphPatternFinderChange | null) => void
  /** Receives an error of a search. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphPatternFinderHandle<
  NodeData = unknown,
  EdgeData = unknown
> {
  /** Removes the control and gives the graph its own look back. */
  (): void
  update(options: GraphPatternFinderOptions<NodeData, EdgeData>): void
  /** Opens the panel, and searches when there is something to search for. */
  open(target?: GraphPatternFinderTarget): void
  close(): void
}

/** What a person searches for. */
export type PatternQuery =
  | { readonly shape: string; readonly label: string }
  | {
      readonly nodeIds: readonly GraphId[]
      /** Null stands for all edges between the nodes. */
      readonly edgeIds: readonly GraphId[] | null
      /** IDs of the fields that must be equal. Null until the first choice. */
      readonly fields: readonly string[] | null
      readonly directed: boolean
    }

/** What the history of the graph keeps of the pattern finder. */
export type PatternPart = {
  readonly query: PatternQuery
  /** The place that shows, or null for all of them. */
  readonly index: number | null
} | null

/**
 * What other controls and the graph itself also use. A static import from the
 * panel would move these files into the first download of every graph.
 */
const TOOLS = {
  awaitsHostSize,
  create,
  createClearItems,
  cutGraph,
  dataFields,
  fieldName,
  graphSurface,
  moveCamera,
  nameCloseButton,
  nodeName,
  openItem,
  paintPanel,
  PANEL_STYLE,
  placeList,
  readClearKeys,
  ROW_STYLE,
  rowHeight,
  selectItem,
  setClearItems,
  showItem,
  sizeCloseButton,
  worldToScreen
}

/** What the panel needs from the control around it. */
export interface PatternFinderHost<NodeData, EdgeData> {
  readonly options: GraphPatternFinderOptions<NodeData, EdgeData>
  readonly isOpen: boolean
  readonly part: PatternPart
  /** Counts the searches that a person or the app started. */
  readonly asked: number
  readonly button: HTMLElement
  readonly tools: typeof TOOLS
  ask(query: PatternQuery): void
  /** Null shows all places. */
  go(index: number | null): void
  setOpen(isOpen: boolean): void
  report(error: unknown): void
}

type Panel = ReturnType<
  typeof import('./pattern-finder-panel.js').createPatternPanel
>
let panelModule: typeof import('./pattern-finder-panel.js') | undefined

/**
 * Turns an element into a button that finds all places with the same structure.
 * People select a few nodes, choose what has to be equal, and go through the
 * places. They can also search for shapes such as triangles. The graph fades
 * everything else. The panel loads when it first opens. Works with every
 * renderer.
 */
export function attachGraphPatternFinder<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphPatternFinderOptions<NodeData, EdgeData>
): GraphPatternFinderHandle<NodeData, EdgeData> {
  const state = engine['state']
  if (state.suspendFilters.has('pattern'))
    throw new Error('This graph already has a pattern finder.')
  validate(initialOptions)
  const document = element.ownerDocument
  const restore = keepAttributes(element, ['style'])
  const button = create(document, 'button')
  button.type = 'button'
  button.setAttribute('data-graphspotlight-bar', '')
  let active = true
  let panel: Panel | undefined

  const host = {
    options: initialOptions,
    isOpen: initialOptions.defaultOpen === true,
    part: null as PatternPart,
    asked: 0,
    button,
    tools: TOOLS,
    ask(query: PatternQuery) {
      if (!active) return
      host.asked++
      host.part = { query, index: null }
      host.isOpen = true
      draw()
    },
    go(index: number | null) {
      if (!active || !host.part) return
      host.part = { ...host.part, index }
      draw()
    },
    setOpen(isOpen: boolean) {
      if (!active) return
      host.isOpen = isOpen
      if (!isOpen) host.part = null
      draw()
    },
    report(error: unknown) {
      if (host.options.onError) host.options.onError(error)
      else throw error
    }
  }

  async function load(): Promise<void> {
    try {
      panelModule ??= await import('./pattern-finder-panel.js')
    } catch (error) {
      return host.report(error)
    }
    if (!active || panel) return
    panel = panelModule.createPatternPanel(element, engine, host)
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
    button.textContent = host.options.labels?.title ?? 'Find pattern'
    button.setAttribute('aria-expanded', String(host.isOpen))
    if (panel) panel.refresh()
    else if (host.isOpen) void load()
  }

  button.addEventListener('click', () => host.setOpen(!host.isOpen))
  element.append(button)
  const stopEvents = engine.onAnyLifecycle(({ type }) => {
    if (type === 'engine:destroyed') active = false
    else if (type === 'render:after' && engine.getTheme() !== styled) draw()
  })
  const removePart = setViewPart<NodeData, EdgeData, PatternPart>(
    engine,
    'pattern',
    {
      read: () => host.part,
      write(part) {
        if (!active) return
        host.part = part
        host.isOpen = part !== null
        draw()
      }
    }
  )
  // The search only fades, so layouts have nothing to wait for.
  state.suspendFilters.set('pattern', () => {})
  draw()

  return Object.assign(
    () => {
      removePart()
      stopEvents()
      panel?.remove()
      active = false
      state.suspendFilters.delete('pattern')
      button.remove()
      restore()
    },
    {
      update(next: GraphPatternFinderOptions<NodeData, EdgeData>) {
        try {
          validate(next)
        } catch (error) {
          if (!next.onError) throw error
          next.onError(error)
          return
        }
        host.options = next
        if (active) draw()
      },
      open(target?: GraphPatternFinderTarget) {
        if (!target) return host.setOpen(true)
        if ('nodeIds' in target) {
          const { nodeIds, edgeIds = null } = target
          return host.ask({ nodeIds, edgeIds, fields: null, directed: true })
        }
        const { shapeId } = target
        const shape = host.options.shapes?.find(({ id }) => id === shapeId)
        if (shape) return host.ask({ shape: shapeId, label: shape.label })
        host.report(
          new TypeError(`The pattern finder has no shape "${shapeId}".`)
        )
      },
      close: () => host.setOpen(false)
    }
  )
}

function validate({
  maxMatches = 1,
  shapes = []
}: Pick<
  GraphPatternFinderOptions<never, never>,
  'maxMatches' | 'shapes'
>): void {
  if (!Number.isInteger(maxMatches) || maxMatches < 1)
    throw new TypeError(
      'The option maxMatches of a pattern finder must be a whole number from 1.'
    )
  const ids = new Set(shapes.map(({ id }) => id))
  if (ids.size < shapes.length || ids.has(''))
    throw new TypeError('Each shape of a pattern finder needs an own ID.')
}
