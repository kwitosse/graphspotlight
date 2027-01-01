import type {
  GraphAnnotation,
  GraphAnnotationAnchor,
  GraphAnnotationLayer,
  GraphAnnotations,
  GraphNoteState,
  GraphNoteType
} from '@graphspotlight/renderer'

import { awaitsHostSize } from './engine-camera.js'
import { createPresentationSnapshot } from './engine-render-snapshot.js'
import type { GraphEngine } from './graph-engine.js'
import {
  create,
  createFoldArrow,
  findItem,
  graphSurface,
  hidesGraph,
  isOnNarrowGraph,
  listName,
  keepAttributes,
  markRow,
  moveCamera,
  nameCloseButton,
  openItem,
  paintFoldingPanel,
  ROW_STYLE,
  rowHeight,
  selectItem,
  showItem,
  UNSEEN_STYLE,
  type GraphItemControlOptions
} from './graph-items.js'
import { keepFitsClearOf } from './covered-areas.js'
import { getGraphLayers, missingLayersError } from './structure.js'

/** The order of the list. `number` is the order of the registry. */
export type GraphNotesSort = 'number' | 'newest' | 'type' | 'author'

export interface GraphNotesTexts {
  /** Name of the control. Defaults to `Notes`. */
  readonly title?: string
  /** How many are left to do. Defaults to `3 open`. */
  readonly openCount?: (count: number) => string
  /** Defaults to `Add note`. */
  readonly add?: string
  /** Where a new note goes. Defaults to `At Checkout`. */
  readonly at?: (name: string) => string
  /** Where a new note goes without a selection. Defaults to `In the middle of the view`. */
  readonly atCenter?: string
  /** Name of the text field. Defaults to `Text`. */
  readonly text?: string
  /** Defaults to `Save`. */
  readonly save?: string
  /** Defaults to `Cancel`. */
  readonly cancel?: string
  /** Defaults to `Edit`. */
  readonly edit?: string
  /** Defaults to `Delete`. */
  readonly remove?: string
  /** Defaults to `Note deleted`. */
  readonly removed?: string
  /** Brings a deleted note back. Defaults to `Undo`. */
  readonly undo?: string
  /** Defaults to `Mark as done`. */
  readonly markDone?: string
  /** Defaults to `Open again`. */
  readonly reopen?: string
  /** Leaves only the number in the graph. Defaults to `Shrink`. */
  readonly shrink?: string
  /** Shows the text in the graph again. Defaults to `Show text`. */
  readonly expand?: string
  /** Defaults to `Shrink all`. */
  readonly shrinkAll?: string
  /** Defaults to `Show all texts`. */
  readonly expandAll?: string
  /** Puts a note elsewhere without dragging it. Defaults to `Move`. */
  readonly move?: string
  /** Name of the choice of a type. Defaults to `Type`. */
  readonly type?: string
  /** Shows notes of every type. Defaults to `All types`. */
  readonly allTypes?: string
  /** A note without a type. Defaults to `No type`. */
  readonly noType?: string
  /** Name of the choice of a state. Defaults to `State`. */
  readonly state?: string
  /** Shows open and done notes. Defaults to `Open and done`. */
  readonly allStates?: string
  /** Defaults to `Open`. */
  readonly open?: string
  /** Defaults to `Done`. */
  readonly done?: string
  /** Name of the choice of an order. Defaults to `Sort`. */
  readonly sort?: string
  /** Default to `By number`, `Newest first`, `By type` and `By author`. */
  readonly sorts?: Readonly<Partial<Record<GraphNotesSort, string>>>
  /** There are no notes. Defaults to `No notes yet`. */
  readonly empty?: string
  /** No note fits the choices. Defaults to `No matching notes`. */
  readonly noMatch?: string
  /** The node or edge is not in the picture. Defaults to `hidden`. */
  readonly hidden?: string
  /** The node or edge is gone. Defaults to `No longer in the graph`. */
  readonly missing?: string
  /** Adds more rows to a long list. Defaults to `Show more`. */
  readonly more?: string
}

export interface GraphNotesOptions extends GraphItemControlOptions {
  /**
   * The notes, from `createGraphAnnotations`. Your app keeps them: `subscribe`
   * tells about changes, and `capture` gives them as JSON. Keep the same object.
   */
  readonly notes: GraphAnnotations
  /** What kinds of notes there are. Without any, nobody has to choose one. */
  readonly types?: readonly GraphNoteType[]
  /** Name of the person at the screen. New notes get it as their author. */
  readonly author?: string
  /** People can read and shrink notes, but not change them. */
  readonly readOnly?: boolean
  /** Shows the list from the start, unless it would cover a graph on a phone. */
  readonly defaultOpen?: boolean
  /** Which notes show first. Defaults to all of them. */
  readonly defaultState?: GraphNoteState
  /** Defaults to `number`. */
  readonly defaultSort?: GraphNotesSort
  /** Going to a node inside of a closed group opens the group. */
  readonly openGroups?: boolean
  /** Text for the time of a note. Defaults to the date in the language of the browser. */
  readonly formatTime?: (time: number) => string
  /**
   * Only for an app that already shows the same notes with its own layer, for
   * example to draw with `attachGraphDrawing`. Without it, the control adds one.
   */
  readonly layer?: GraphAnnotationLayer
  /** Translate the texts. */
  readonly labels?: GraphNotesTexts
  /** Receives an error of a function of the app. Without it, it is thrown. */
  readonly onError?: (error: unknown) => void
}

export interface GraphNotesHandle {
  /** Removes the control and its layer. The notes stay in the registry. */
  (): void
  update(options: GraphNotesOptions): void
  /** Selects a note and moves the camera to its place. */
  goTo(id: string): void
  /**
   * Opens the form for a new note, for example from a context menu. Without an
   * anchor, the note goes to the selected node or edge.
   */
  add(anchor?: GraphAnnotationAnchor): void
}

/**
 * What the graph itself also uses. A static import from the panel would move
 * these files into the first download of every graph.
 */
const TOOLS = {
  awaitsHostSize,
  create,
  createFoldArrow,
  createPresentationSnapshot,
  findItem,
  getGraphLayers,
  graphSurface,
  hidesGraph,
  isOnNarrowGraph,
  listName,
  keepFitsClearOf,
  markRow,
  missingLayersError,
  moveCamera,
  nameCloseButton,
  openItem,
  paintFoldingPanel,
  ROW_STYLE,
  rowHeight,
  selectItem,
  showItem,
  UNSEEN_STYLE
}
export type NoteTools = typeof TOOLS

/** What the panel needs from the control around it. */
export interface NotesHost {
  readonly options: GraphNotesOptions
  readonly tools: NoteTools
  report(error: unknown): void
}

export type NoteChange = Partial<Omit<GraphAnnotation, 'id'>>

type Panel = ReturnType<
  typeof import('./graph-notes-panel.js').createNotesPanel
>

/**
 * Turns an element into a list of all notes on the graph, and shows the notes in
 * the graph. People filter them by type and state, sort them, go to their place,
 * write new ones and mark them as done. A press on a note in the graph shrinks
 * it to a badge with its number, and another press opens it. The code loads on
 * its own. Works with every renderer that has layers.
 */
export function attachGraphNotes<NodeData, EdgeData>(
  element: HTMLElement,
  engine: GraphEngine<NodeData, EdgeData>,
  initialOptions: GraphNotesOptions
): GraphNotesHandle {
  const restore = keepAttributes(element, ['style', 'role', 'aria-label'])
  element.style.display = 'none'
  let active = true
  let panel: Panel | undefined
  /** Steps that an app takes before the code is there. */
  let waiting: ((panel: Panel) => void)[] = []
  const host = {
    options: initialOptions,
    tools: TOOLS,
    report(error: unknown) {
      if (host.options.onError) host.options.onError(error)
      else throw error
    }
  }

  async function load(): Promise<void> {
    try {
      const { createNotesPanel } = await import('./graph-notes-panel.js')
      if (!active) return
      panel = createNotesPanel(element, engine, host)
    } catch (error) {
      return host.report(error)
    }
    for (const step of waiting) step(panel)
    waiting = []
  }
  const run = (step: (panel: Panel) => void) => {
    if (panel) step(panel)
    else if (active) waiting.push(step)
  }
  const stopEvents = engine.onLifecycle('engine:destroyed', () => remove())
  const remove = () => {
    active = false
    stopEvents()
    panel?.remove()
    panel = undefined
  }
  void load()

  return Object.assign(
    () => {
      remove()
      restore()
    },
    {
      update(next: GraphNotesOptions) {
        host.options = next
        panel?.update()
      },
      goTo: (id: string) => run((panel) => panel.goTo(id)),
      add: (anchor?: GraphAnnotationAnchor) =>
        run((panel) => panel.startNote(anchor))
    }
  )
}
