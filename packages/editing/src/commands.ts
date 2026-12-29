import type {
  GraphBatchOperation,
  GraphId,
  NodePositionUpdate,
  Point
} from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'

import {
  copySubgraph,
  parseSubgraphClipboard,
  planPasteSubgraph,
  serializeSubgraphClipboard,
  type PasteSubgraphOptions,
  type SubgraphClipboard
} from './clipboard.js'
import { isFieldKey } from './dom-events.js'
import { isMoveClaimed } from './move-claims.js'
import type { EditHistory } from './history.js'

/** @experimental */
export type EditCommand =
  | 'undo'
  | 'redo'
  | 'copy'
  | 'cut'
  | 'paste'
  | 'duplicate'
  | 'delete'
  | 'select-all'

/**
 * Keys for each command, such as `'Mod+D'` or `['Delete', 'Backspace']`. `Mod` is
 * Command on a Mac and Ctrl elsewhere. `false` turns the keys of a command off.
 *
 * @experimental
 */
export type EditCommandKeys = Partial<
  Record<EditCommand, string | readonly string[] | false>
>

/** @experimental */
export type EditCommandResult =
  | {
      readonly ok: true
      readonly command: EditCommand
      /** What is selected afterwards. */
      readonly selection: EditSelection
    }
  | {
      readonly ok: false
      readonly command: EditCommand
      /**
       * `empty`: nothing to work on. `busy`: another edit is open. `blocked`:
       * `canRun` said no. `conflict`: the graph has changed since the step.
       */
      readonly reason: 'empty' | 'busy' | 'blocked' | 'conflict'
    }

/** @experimental */
export interface EditSelection {
  readonly nodeIds: readonly GraphId[]
  readonly edgeIds: readonly GraphId[]
}

/** @experimental */
export interface EditCommandsOptions<N = unknown, E = unknown> {
  readonly history: EditHistory<N, E>
  /** Record nodes that people move, with any input, as steps. Default true. */
  readonly recordMoves?: boolean
  /** Return false to block a command, for example in a read-only graph. */
  readonly canRun?: (command: EditCommand) => boolean
  /**
   * World distance between an original and its copy. Pasting again moves by it
   * once more. Default `{ x: 40, y: 40 }`.
   */
  readonly pasteOffset?: Point
  /** Chooses the ids of copies, as for `planPasteSubgraph`. */
  readonly createId?: PasteSubgraphOptions['createId']
  /**
   * Also write copies to the clipboard of the system as JSON, and paste graphs
   * from there, for example from another tab. The data of nodes and edges must
   * be JSON, and pasted data can come from anywhere. Default false.
   */
  readonly systemClipboard?: boolean
  /** Names of the steps, for example for an undo button. English by default. */
  readonly labels?: Partial<
    Record<'move' | 'cut' | 'paste' | 'duplicate' | 'delete', string>
  >
  /** Selects items. By default in the engine; set it when the app owns the selection. */
  readonly onSelect?: (selection: EditSelection) => void
  /** Hears about every command, also about those that did nothing. */
  readonly onResult?: (result: EditCommandResult) => void
}

/** @experimental */
export interface EditCommands {
  run(command: EditCommand): EditCommandResult
  /**
   * Listens for keys on an element that contains the graph. Keys in form fields
   * keep their meaning. A click on the graph then focuses the element, so that
   * the keys arrive. Returns a function that stops it.
   */
  bindKeys(target: HTMLElement, keys?: EditCommandKeys): () => void
  dispose(): void
}

const DEFAULT_KEYS: Required<EditCommandKeys> = {
  undo: 'Mod+Z',
  redo: ['Mod+Shift+Z', 'Mod+Y'],
  copy: 'Mod+C',
  cut: 'Mod+X',
  paste: 'Mod+V',
  duplicate: 'Mod+D',
  delete: ['Delete', 'Backspace'],
  'select-all': 'Mod+A'
}
const FIELDS =
  'input,textarea,select,[contenteditable]:not([contenteditable="false"])'
/** A browser that lets a page paste says so within this time. */
const PASTE_EVENT_MS = 60

function matches(event: KeyboardEvent, shortcut: string): boolean {
  const parts = shortcut.toLowerCase().split('+')
  const key = parts.pop()
  // Cyrillic or Greek layouts report their own letter.
  const pressed = /^\P{ASCII}$/u.test(event.key)
    ? event.code.replace('Key', '')
    : event.key
  return (
    pressed.toLowerCase() === key &&
    (event.ctrlKey || event.metaKey) === parts.includes('mod') &&
    event.shiftKey === parts.includes('shift') &&
    event.altKey === parts.includes('alt')
  )
}

/**
 * The usual commands of an editor on the selection of a graph: copy, cut, paste,
 * duplicate, delete, select all, undo and redo. Each is one step in `history`,
 * and nodes that people move are recorded too.
 *
 * @experimental
 */
export function createEditCommands<N, E>(
  engine: GraphEngine<N, E>,
  options: EditCommandsOptions<N, E>
): EditCommands {
  const { history, labels = {} } = options
  const { store } = engine
  const unbind = new Set<() => void>()
  let clipboard: SubgraphClipboard<N, E> | null = null
  let written: string | null = null
  let pastes = 0

  const selection = (): EditSelection => {
    const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
    // A closed group can be selected, but it is no node of the graph.
    return {
      nodeIds: selectedNodeIds.filter((id) => store.getNode(id)),
      edgeIds: selectedEdgeIds.filter((id) => store.getEdge(id))
    }
  }
  const select = (next: EditSelection): void => {
    if (options.onSelect) options.onSelect(next)
    else
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds: next.nodeIds,
        selectedEdgeIds: next.edgeIds
      })
  }

  /** By the offset, or into the middle of the view when that is elsewhere. */
  const pasteBy = (content: SubgraphClipboard<N, E>): Point => {
    const step = options.pasteOffset ?? { x: 40, y: 40 }
    const offset = { x: step.x * pastes, y: step.y * pastes }
    const places = content.nodes.flatMap(({ position }) => position ?? [])
    if (places.length === 0) return offset
    const { center, width, height, zoom } = engine.getViewport()
    const isInView = places.some(
      ({ x, y }) =>
        Math.abs(x + offset.x - center.x) < width / zoom / 2 &&
        Math.abs(y + offset.y - center.y) < height / zoom / 2
    )
    if (isInView) return offset
    const middle = (axis: 'x' | 'y'): number => {
      const values = places.map((place) => place[axis])
      return (
        (values.reduce((a, b) => Math.min(a, b)) +
          values.reduce((a, b) => Math.max(a, b))) /
        2
      )
    }
    return {
      x: center.x - middle('x') + step.x * (pastes - 1),
      y: center.y - middle('y') + step.y * (pastes - 1)
    }
  }
  const insert = (
    label: string,
    content: SubgraphClipboard<N, E>,
    offset: Point
  ): void => {
    const plan = planPasteSubgraph(store, content, {
      offset,
      createId: options.createId
    })
    history.apply(label, plan.operations)
    select({ nodeIds: [...plan.nodeIds.values()], edgeIds: [] })
  }
  const remove = (label: string, { nodeIds, edgeIds }: EditSelection): void => {
    const edges = new Set(edgeIds)
    for (const id of nodeIds)
      for (const edge of store.getIncidentEdges(id)) edges.add(edge.id)
    const operations: GraphBatchOperation<N, E>[] = [
      ...[...edges].map((id) => ({ type: 'remove-edge' as const, id })),
      ...nodeIds.map((id) => ({ type: 'remove-node' as const, id }))
    ]
    history.apply(label, operations)
    select({ nodeIds: [], edgeIds: [] })
  }
  const copy = (): boolean => {
    const result = copySubgraph(store, selection().nodeIds)
    if (!result.ok) return false
    clipboard = result.clipboard
    pastes = 0
    written = null
    if (options.systemClipboard) {
      const text = serializeSubgraphClipboard(clipboard)
      // Without permission or a secure page, copies stay in this graph.
      globalThis.navigator?.clipboard?.writeText(text).then(
        () => (written = text),
        () => {}
      )
    }
    return true
  }

  const work = (command: EditCommand): 'busy' | 'conflict' | 'empty' | null => {
    if (command === 'undo' || command === 'redo') {
      const result = history[command]()
      return result.ok ? null : result.reason
    }
    const selected = selection()
    if (command === 'select-all') {
      const { nodes, edges } = engine.viewSnapshot()
      if (nodes.length === 0) return 'empty'
      select({
        nodeIds: nodes.flatMap(({ id }) => (store.getNode(id) ? id : [])),
        edgeIds: edges.flatMap(({ id }) => (store.getEdge(id) ? id : []))
      })
      return null
    }
    if (command === 'copy') return copy() ? null : 'empty'
    if (history.getState().recording) return 'busy'
    if (command === 'paste') {
      if (!clipboard) return 'empty'
      pastes += 1
      insert(labels.paste ?? 'Paste', clipboard, pasteBy(clipboard))
      return null
    }
    if (command === 'duplicate') {
      const result = copySubgraph(store, selected.nodeIds)
      if (!result.ok) return 'empty'
      insert(
        labels.duplicate ?? 'Duplicate',
        result.clipboard,
        options.pasteOffset ?? { x: 40, y: 40 }
      )
      return null
    }
    if (command === 'cut') {
      if (!copy()) return 'empty'
      remove(labels.cut ?? 'Cut', { ...selected, edgeIds: [] })
      return null
    }
    if (selected.nodeIds.length + selected.edgeIds.length === 0) return 'empty'
    remove(labels.delete ?? 'Delete', selected)
    return null
  }

  const run = (command: EditCommand): EditCommandResult => {
    const reason =
      options.canRun?.(command) === false ? 'blocked' : work(command)
    const result: EditCommandResult =
      reason === null
        ? { ok: true, command, selection: selection() }
        : { ok: false, command, reason }
    options.onResult?.(result)
    return result
  }

  const stopMoves =
    options.recordMoves === false
      ? undefined
      : engine.onLifecycle(
          'nodes:moved',
          ({ from }: { readonly from: readonly NodePositionUpdate[] }) => {
            // A move to another lane is one step together with the new lane.
            if (!isMoveClaimed(engine, from))
              history.recordMove(from, labels.move)
          }
        )

  return Object.freeze({
    run,
    bindKeys(target: HTMLElement, keys: EditCommandKeys = {}) {
      const shortcuts = Object.entries({ ...DEFAULT_KEYS, ...keys }).flatMap(
        ([command, value]) =>
          (typeof value === 'string' ? [value] : value || []).map(
            (shortcut) => ({ command: command as EditCommand, shortcut })
          )
      )
      let pasting: ReturnType<typeof setTimeout> | undefined
      const onKeyDown = (event: KeyboardEvent): void => {
        if (
          event.defaultPrevented ||
          event.isComposing ||
          isFieldKey(event, FIELDS)
        )
          return
        const found = shortcuts.find(({ shortcut }) => matches(event, shortcut))
        if (!found) return
        // Marked text, for example in a panel next to the graph, comes first.
        if (
          (found.command === 'copy' || found.command === 'cut') &&
          document.getSelection?.()?.toString()
        )
          return
        if (found.command === 'paste' && options.systemClipboard) {
          // Only the paste event that follows may read the clipboard.
          clearTimeout(pasting)
          pasting = setTimeout(() => {
            pasting = undefined
            run('paste')
          }, PASTE_EVENT_MS)
          return
        }
        event.preventDefault()
        run(found.command)
      }
      const onPaste = (event: ClipboardEvent): void => {
        if (pasting === undefined) return
        clearTimeout(pasting)
        pasting = undefined
        const text = event.clipboardData?.getData('text/plain') ?? ''
        const content = text === written ? null : parseSubgraphClipboard(text)
        if (content) {
          clipboard = content as SubgraphClipboard<N, E>
          written = text
          pastes = 0
        } else if (written !== null && text !== written)
          // Something else was copied since, so there is no graph to paste.
          return
        event.preventDefault()
        run('paste')
      }
      // The graph handles its presses itself, so the browser keeps text marked
      // that a click elsewhere would clear.
      const onPointerDown = (event: PointerEvent): void => {
        if (event.defaultPrevented && target.contains(event.target as Node))
          document.getSelection?.()?.removeAllRanges()
      }
      const document = target.ownerDocument
      // Without a tab index, a click would leave the focus where it was.
      const makesFocusable =
        target !== document.body && !target.hasAttribute('tabindex')
      if (makesFocusable) target.tabIndex = -1
      target.addEventListener('keydown', onKeyDown)
      document.addEventListener('paste', onPaste)
      document.addEventListener('pointerdown', onPointerDown)
      const stop = (): void => {
        clearTimeout(pasting)
        target.removeEventListener('keydown', onKeyDown)
        document.removeEventListener('paste', onPaste)
        document.removeEventListener('pointerdown', onPointerDown)
        if (makesFocusable) target.removeAttribute('tabindex')
        unbind.delete(stop)
      }
      unbind.add(stop)
      return stop
    },
    dispose() {
      stopMoves?.()
      for (const stop of unbind) stop()
      clipboard = null
    }
  })
}
