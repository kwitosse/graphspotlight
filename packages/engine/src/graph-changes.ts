import type {
  GraphId,
  GraphSnapshot,
  RawGraphInput
} from '@graphspotlight/core'

import { awaitsHostSize, repeatLastFit } from './engine-camera.js'
import { createEdgeLabel, createNodeLabel } from './engine-render-snapshot.js'
import { setControlFilters } from './engine-view.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  createFoldArrow,
  fieldName,
  graphSurface,
  hidesGraph,
  isOnNarrowGraph,
  listName,
  keepAttributes,
  markRow,
  moveCamera,
  nameCloseButton,
  nodeName,
  openItem,
  paintFoldingPanel,
  ROW_STYLE,
  rowHeight,
  selectItem,
  UNSEEN_STYLE,
  type GraphItem,
  type GraphItemControlOptions
} from './graph-items.js'
import { groupViewNodeId } from './grouped-view.js'
import { keepFitsClearOf } from './covered-areas.js'
import { ownNodeSize } from './node-size.js'
import { createGraphPositionMemory } from './position-memory.js'
import { getGraphLayers } from './structure.js'
import { evaluateStyleRules } from './style-rules.js'
import { setViewPart } from './view-parts.js'

export type GraphChangeKind = 'added' | 'removed' | 'changed'

/** Which version the graph shows. `both` shows the differences. */
export type GraphChangesVersion = 'before' | 'both' | 'after'

/** The IDs of the nodes and edges that differ. */
export interface GraphChangeSet {
  readonly addedNodeIds: readonly GraphId[]
  readonly removedNodeIds: readonly GraphId[]
  readonly changedNodeIds: readonly GraphId[]
  readonly addedEdgeIds: readonly GraphId[]
  readonly removedEdgeIds: readonly GraphId[]
  readonly changedEdgeIds: readonly GraphId[]
}

export interface GraphChangesTexts {
  /** Name of the control. Defaults to `Changes`. */
  readonly title?: string
  /** Name of the switch for screen readers. Defaults to `Version`. */
  readonly version?: string
  /** Defaults to `Before`. */
  readonly before?: string
  /** Defaults to `Both`. */
  readonly both?: string
  /** Defaults to `After`. */
  readonly after?: string
  /** Defaults to `New`. */
  readonly added?: string
  /** Defaults to `Removed`. */
  readonly removed?: string
  /** Defaults to `Changed`. */
  readonly changed?: string
  readonly previous?: string
  readonly next?: string
  /** Before the first step. Defaults to `9 changes`. */
  readonly count?: (count: number) => string
  /** Defaults to `2 of 9`. */
  readonly position?: (position: number, count: number) => string
  /** Both versions are the same. Defaults to `No changes`. */
  readonly noChanges?: string
  /** Name of the choice for everything that is the same. Defaults to `Unchanged`. */
  readonly unchanged?: string
  /** Defaults to `Show`. */
  readonly show?: string
  /** Defaults to `Fade`. */
  readonly fade?: string
  /** Defaults to `Hide`. */
  readonly hide?: string
  /** Adds more rows to a long list. Defaults to `Show more`. */
  readonly more?: string
  /** The change is not in the picture. Defaults to `Hidden by a filter`. */
  readonly hidden?: string
  /** Stands for a missing value. Defaults to `none`. */
  readonly none?: string
  /**
   * Names of the fields of an item: `label`, `source`, `target`, `directed` and
   * those in your data. Defaults to words made from the name.
   */
  readonly field?: (name: string) => string
}

export interface GraphChangesOptions<
  NodeData = unknown,
  EdgeData = unknown
> extends GraphItemControlOptions {
  /**
   * The earlier version, as data or from `engine.snapshot()`. The graph itself
   * is the later one. Null compares nothing and hides the control. Keep the same
   * object while it is the same version.
   */
  readonly before:
    | RawGraphInput<NodeData, EdgeData>
    | GraphSnapshot<NodeData, EdgeData>
    | null
    | undefined
  /** What shows first. Defaults to `both`. */
  readonly defaultVersion?: GraphChangesVersion
  /**
   * What happens to everything that is the same, while both versions show.
   * People can choose another one. Defaults to `fade`.
   */
  readonly defaultUnchanged?: 'show' | 'fade' | 'hide'
  /**
   * Going to a node inside of a closed group opens the group. Otherwise it leads
   * to the closed group.
   */
  readonly openGroups?: boolean
  /** Shows the list of all changes from the start, unless it would cover a graph on a phone. */
  readonly defaultOpen?: boolean
  /**
   * The values to compare and to show, by their name. Leave out what changes all
   * the time, such as the time of an import. Defaults to everything in `data`
   * and `attributes`. Names, ends and directions always count, places never.
   * Define it once instead of in every render.
   */
  readonly fields?: (
    item: GraphItem<NodeData, EdgeData>
  ) => Readonly<Record<string, unknown>> | null | undefined
  /** Text for a value of the data. Undefined uses the default. */
  readonly formatValue?: (value: unknown, name: string) => string | undefined
  /** Translate the texts. */
  readonly labels?: GraphChangesTexts
  /** Reports what differs, and null while there is nothing to compare. */
  readonly onChangesChange?: (changes: GraphChangeSet | null) => void
  /** Receives an error of `fields` or of the earlier version. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphChangesHandle<NodeData = unknown, EdgeData = unknown> {
  /** Removes the control. The graph shows its current version again. */
  (): void
  update(options: GraphChangesOptions<NodeData, EdgeData>): void
  /** Goes to the next change, and from the last one to the first. */
  next(): void
  previous(): void
  setVersion(version: GraphChangesVersion): void
}

/** What the history of the graph keeps of the comparison. */
export interface ChangesPart {
  readonly version: GraphChangesVersion
  readonly unchanged: 'show' | 'fade' | 'hide'
}

/**
 * What other controls and the graph itself also use. A static import from the
 * panel would move these files into the first download of every graph.
 */
const TOOLS = {
  awaitsHostSize,
  create,
  createFoldArrow,
  createEdgeLabel,
  createGraphPositionMemory,
  createNodeLabel,
  evaluateStyleRules,
  fieldName,
  getGraphLayers,
  graphSurface,
  hidesGraph,
  isOnNarrowGraph,
  groupViewNodeId,
  listName,
  keepFitsClearOf,
  markRow,
  moveCamera,
  nameCloseButton,
  nodeName,
  openItem,
  ownNodeSize,
  paintFoldingPanel,
  repeatLastFit,
  ROW_STYLE,
  rowHeight,
  selectItem,
  setControlFilters,
  UNSEEN_STYLE
}
export type ChangeTools = typeof TOOLS

/** What the panel needs from the control around it. */
export interface ChangesHost<NodeData, EdgeData> {
  readonly options: GraphChangesOptions<NodeData, EdgeData>
  readonly part: ChangesPart
  readonly tools: ChangeTools
  change(next: Partial<ChangesPart>): void
  report(error: unknown): void
}

type Panel = ReturnType<
  typeof import('./graph-changes-panel.js').createChangesPanel
>
let panelModule: typeof import('./graph-changes-panel.js') | undefined

/**
 * Turns an element into a control that shows what differs between an earlier
 * version and the graph. New, removed and changed items get a color and a sign,
 * and removed ones appear pale at their old place, without entering the data. A
 * list names the old and the new values, and a switch goes back to either
 * version. Nodes keep their places. The code loads with the first comparison.
 * Works with every renderer.
 */
export function attachGraphChanges<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphChangesOptions<NodeData, EdgeData>
): GraphChangesHandle<NodeData, EdgeData> {
  const state = engine['state']
  if (state.suspendFilters.has('changes'))
    throw new Error('This graph already shows changes.')
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  element.style.display = 'none'
  let active = true
  let panel: Panel | undefined
  let loading = false

  const host = {
    options: initialOptions,
    part: {
      version: initialOptions.defaultVersion ?? 'both',
      unchanged: initialOptions.defaultUnchanged ?? 'fade'
    } as ChangesPart,
    tools: TOOLS,
    change(next: Partial<ChangesPart>) {
      if (!active) return
      host.part = { ...host.part, ...next }
      panel?.refresh()
    },
    report(error: unknown) {
      if (host.options.onError) host.options.onError(error)
      else throw error
    }
  }

  async function load(): Promise<void> {
    loading = true
    try {
      panelModule ??= await import('./graph-changes-panel.js')
    } catch (error) {
      loading = false
      return host.report(error)
    }
    if (!active || panel) return
    panel = panelModule.createChangesPanel(element, engine, host)
    panel.refresh()
    for (const by of waiting) panel.step(by)
    waiting = []
  }
  /** Steps that an app takes before the code is there. */
  let waiting: number[] = []
  function step(by: number): void {
    if (panel) panel.step(by)
    else if (active && host.options.before) waiting.push(by)
  }
  function refresh(): void {
    if (!active) return
    if (panel) panel.refresh()
    else if (host.options.before && !loading) void load()
  }

  const removePart = setViewPart<NodeData, EdgeData, ChangesPart>(
    engine,
    'changes',
    { read: () => host.part, write: (part) => host.change(part) }
  )
  // Layouts must place the hidden items too, or they would appear anywhere.
  state.suspendFilters.set('changes', () => panel?.suspend())
  const stopEvents = engine.onLifecycle('engine:destroyed', () => {
    active = false
    panel?.remove()
    panel = undefined
  })
  refresh()

  return Object.assign(
    () => {
      active = false
      removePart()
      stopEvents()
      panel?.remove()
      panel = undefined
      state.suspendFilters.delete('changes')
      restore()
    },
    {
      update(next: GraphChangesOptions<NodeData, EdgeData>) {
        host.options = next
        refresh()
      },
      next: () => step(1),
      previous: () => step(-1),
      setVersion: (version: GraphChangesVersion) => host.change({ version })
    }
  )
}
