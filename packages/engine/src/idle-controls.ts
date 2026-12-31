import type {
  GraphAnalysisHandle,
  GraphChangesHandle,
  GraphContextMenuHandle,
  GraphExpandHandle,
  GraphFilterHandle,
  GraphGroupPickerHandle,
  GraphHistoryHandle,
  GraphHistoryState,
  GraphLayoutPickerHandle,
  GraphMergedEdgesHandle,
  GraphNotesHandle,
  GraphPathFinderHandle,
  GraphPatternFinderHandle,
  GraphSavedViewsHandle,
  GraphSearchHandle,
  GraphStylePickerHandle,
  GraphTimelineHandle
} from './index.js'
import { NO_GROUPING } from './graph-grouping.js'

/** A control of the engine, as every binding connects it with a component. */
export interface ControlHandle<Options> {
  (): void
  update(options: Options): void
}

/** What an app can call on a control. */
export type ControlMethods<Handle> = Omit<Handle, 'update'>

const nothing = (): void => {}

// What the methods of a component answer while there is no graph.
export const idleSearch: ControlMethods<GraphSearchHandle> = { focus: nothing }
export const idleFilter: ControlMethods<GraphFilterHandle> = {
  getHidden: () => ({}),
  setHidden: nothing,
  getRanges: () => ({}),
  setRanges: nothing
}
export const idleStylePicker: ControlMethods<GraphStylePickerHandle> = {
  getChoice: () => ({ colorBy: null, sizeBy: null }),
  setChoice: nothing
}
export const idleGroupPicker: ControlMethods<GraphGroupPickerHandle> = {
  getGrouping: () => NO_GROUPING,
  setGrouping: nothing
}
export const idleContextMenu: ControlMethods<GraphContextMenuHandle> = {
  open: () => false,
  close: nothing
}
export const idleExpand: ControlMethods<GraphExpandHandle> = {
  open: nothing,
  close: nothing,
  getOpened: () => []
}
export const idleMergedEdges: ControlMethods<GraphMergedEdgesHandle> =
  idleExpand
export const idlePathFinder: ControlMethods<GraphPathFinderHandle> = {
  open: nothing,
  close: nothing
}
export const idlePatternFinder: ControlMethods<GraphPatternFinderHandle> = {
  open: nothing,
  close: nothing
}
export const idleChanges: ControlMethods<GraphChangesHandle> = {
  next: nothing,
  previous: nothing,
  setVersion: nothing
}
export const idleNotes: ControlMethods<GraphNotesHandle> = {
  goTo: nothing,
  add: nothing
}
export const idleLayoutPicker: ControlMethods<GraphLayoutPickerHandle> = {
  getChoice: () => null,
  setChoice: () => Promise.resolve()
}
export const idleSavedViews: ControlMethods<GraphSavedViewsHandle> = {
  save: () => null,
  open: () => false,
  getViews: () => [],
  setViews: nothing
}
/** Only a component can be without a state, because it can be without a graph. */
export interface HistoryMethods extends Omit<
  GraphHistoryHandle,
  'update' | 'getState'
> {
  /** Null while there is no graph. */
  getState(): GraphHistoryState | null
}
export const idleHistory: HistoryMethods = {
  back: () => false,
  forward: () => false,
  goTo: () => false,
  getState: () => null,
  setState: nothing,
  clear: nothing
}
export const idleAnalysis: ControlMethods<GraphAnalysisHandle> = {
  ask: nothing,
  getQuestion: () => null
}
export const idleTimeline: ControlMethods<GraphTimelineHandle> = {
  play: nothing,
  pause: nothing,
  isPlaying: () => false,
  getTime: () => null,
  setTime: nothing,
  getSpan: () => null,
  setSpan: nothing
}

/**
 * The methods of a control for as long as its component lives. They go to the
 * control of the current graph, and to `idle` while there is none.
 */
export function forwardMethods<Methods extends object>(
  idle: Methods,
  current: () => Methods | null
): Methods {
  const forward = (name: string) => [
    name,
    (...values: unknown[]) => {
      const method: unknown = Reflect.get(current() ?? idle, name)
      return typeof method === 'function' ? method(...values) : undefined
    }
  ]
  return Object.fromEntries(Object.keys(idle).map(forward)) as Methods
}
