import type { GraphId } from '@graphspotlight/core'
import type { InteractionRenderState } from '@graphspotlight/renderer'
import { DEFAULT_INTERACTION_RENDER_STATE } from '@graphspotlight/renderer/internal'

/** Logical graph focus, independent of DOM focus and selection. */
export type FocusTarget =
  | { readonly type: 'node'; readonly nodeId: GraphId }
  | { readonly type: 'edge'; readonly edgeId: GraphId }
  | null

/**
 * Creates an immutable keyboard focus target for a node, an edge or nothing.
 */
export function createFocusState(target: FocusTarget = null): FocusTarget {
  return target === null ? null : Object.freeze({ ...target })
}
export function clearFocus(): FocusTarget {
  return null
}
function sameTarget(a: FocusTarget, b: FocusTarget): boolean {
  if (a === null || b === null) return a === b
  return a.type === 'node' && b.type === 'node'
    ? String(a.nodeId) === String(b.nodeId)
    : a.type === 'edge' &&
        b.type === 'edge' &&
        String(a.edgeId) === String(b.edgeId)
}
/** Clear removed/filtered items, preserving the visible list's ID representation. */
export function reconcileFocus(
  target: FocusTarget,
  visible: readonly Exclude<FocusTarget, null>[]
): FocusTarget {
  return createFocusState(
    visible.find((item) => sameTarget(item, target)) ?? null
  )
}
/** Wrap in application-supplied order; absent focus starts at the appropriate end. */
export function moveFocus(
  target: FocusTarget,
  visible: readonly Exclude<FocusTarget, null>[],
  direction: 'next' | 'previous' = 'next'
): FocusTarget {
  if (!visible.length) return null
  const index = visible.findIndex((item) => sameTarget(item, target))
  const next =
    index < 0
      ? direction === 'next'
        ? 0
        : visible.length - 1
      : (index + (direction === 'next' ? 1 : -1) + visible.length) %
        visible.length
  return createFocusState(visible[next])
}

/**
 * Copies the focused id into the interaction state that a renderer draws. Other
 * fields of `interaction` are kept.
 */
export function focusToInteractionRenderState(
  target: FocusTarget,
  interaction: InteractionRenderState = DEFAULT_INTERACTION_RENDER_STATE
): InteractionRenderState {
  return {
    ...interaction,
    focusedNodeId: target?.type === 'node' ? target.nodeId : null,
    focusedEdgeId: target?.type === 'edge' ? target.edgeId : null
  }
}
export type GraphKeyboardCommand =
  | 'clearSelection'
  | 'clearFocus'
  | 'clearHighlight'
  | 'fitSelected'
  | 'fitFocused'
  | 'focusNextNode'
  | 'focusPreviousNode'
  | 'toggleFocusedSelection'
/** Adapters determine editability, including ancestors, shadow DOM and app editors. */
export interface KeyboardInput {
  readonly key: string
  readonly altKey?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
  readonly shiftKey?: boolean
  readonly editable?: boolean
  readonly isComposing?: boolean
  readonly defaultPrevented?: boolean
}
export interface KeyboardShortcut {
  readonly command: string
  readonly key: string
  readonly altKey?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
  readonly shiftKey?: boolean
  readonly preventDefault?: boolean
}
export interface KeyboardMatchOptions {
  readonly enabled?: boolean
  readonly allowEditable?: boolean
}
/** Optional bindings; importing them never installs listeners. */
export const DEFAULT_GRAPH_SHORTCUTS: readonly KeyboardShortcut[] =
  Object.freeze(
    [
      { command: 'clearSelection', key: 'Escape', preventDefault: true },
      { command: 'fitSelected', key: 'f', preventDefault: true },
      { command: 'fitFocused', key: 'Enter', preventDefault: true },
      { command: 'focusNextNode', key: 'ArrowRight', preventDefault: true },
      { command: 'focusNextNode', key: 'ArrowDown', preventDefault: true },
      { command: 'focusPreviousNode', key: 'ArrowLeft', preventDefault: true },
      { command: 'focusPreviousNode', key: 'ArrowUp', preventDefault: true },
      { command: 'toggleFocusedSelection', key: ' ', preventDefault: true }
    ].map((shortcut) => Object.freeze(shortcut))
  )
/** Exact key/modifier matching. First match wins; no DOM access or side effects. */
export function matchKeyboardShortcut(
  input: KeyboardInput,
  shortcuts: readonly KeyboardShortcut[],
  options: KeyboardMatchOptions = {}
): KeyboardShortcut | null {
  if (
    options.enabled === false ||
    input.defaultPrevented ||
    input.isComposing ||
    (input.editable && !options.allowEditable)
  )
    return null
  return (
    shortcuts.find(
      (shortcut) =>
        shortcut.key === input.key &&
        Boolean(shortcut.altKey) === Boolean(input.altKey) &&
        Boolean(shortcut.ctrlKey) === Boolean(input.ctrlKey) &&
        Boolean(shortcut.metaKey) === Boolean(input.metaKey) &&
        Boolean(shortcut.shiftKey) === Boolean(input.shiftKey)
    ) ?? null
  )
}
