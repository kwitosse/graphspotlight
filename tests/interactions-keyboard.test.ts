import { describe, expect, it } from 'vitest'
import {
  createFocusState,
  clearFocus,
  moveFocus,
  reconcileFocus,
  focusToInteractionRenderState,
  matchKeyboardShortcut,
  DEFAULT_GRAPH_SHORTCUTS,
  type FocusTarget
} from '@graphspotlight/interactions'
import { mergeInteractionRenderState } from '@graphspotlight/renderer'

const items: Exclude<FocusTarget, null>[] = [
  { type: 'node', nodeId: 1 },
  { type: 'edge', edgeId: '1' },
  { type: 'node', nodeId: 'b' }
]
describe('logical focus', () => {
  it('wraps in caller order and keeps node and edge identity separate', () => {
    const first = moveFocus(null, items)
    expect(first).toEqual(items[0])
    expect(moveFocus(first, items)).toEqual(items[1])
    expect(moveFocus(first, items, 'previous')).toEqual(items[2])
    expect(moveFocus(null, items, 'previous')).toEqual(items[2])
    expect(moveFocus({ type: 'node', nodeId: '1' }, items)).toEqual(items[1])
    expect(moveFocus(items[2], items)).toEqual(first)
  })
  it('clears vanished targets and empty lists without stale references', () => {
    expect(reconcileFocus(items[1], [items[0]])).toBeNull()
    expect(reconcileFocus({ type: 'node', nodeId: '1' }, items)).toEqual(
      items[0]
    )
    expect(moveFocus(items[0], [])).toBeNull()
    expect(clearFocus()).toBeNull()
    const input = { type: 'node' as const, nodeId: 'a' }
    const frozen = createFocusState(input)
    input.nodeId = 'b'
    expect(frozen).toEqual({ type: 'node', nodeId: 'a' })
    expect(Object.isFrozen(frozen)).toBe(true)
  })
  it('replaces node/edge focus while preserving selection, highlight, hover and drag', () => {
    const base = mergeInteractionRenderState({
      focusedNodeId: 'a',
      selectedNodeIds: ['a'],
      highlightedEdgeIds: ['e'],
      hoveredNodeId: 'b',
      draggingNodeId: 'c'
    })
    const result = focusToInteractionRenderState(
      { type: 'edge', edgeId: 'e' },
      base
    )
    expect(result).toEqual({ ...base, focusedNodeId: null, focusedEdgeId: 'e' })
    expect(focusToInteractionRenderState(null, result)).toEqual({
      ...base,
      focusedNodeId: null,
      focusedEdgeId: null
    })
    expect(base.focusedNodeId).toBe('a')
  })
})
describe('optional shortcut matching', () => {
  it('requires exact modifiers and supports remapping/disablement', () => {
    expect(
      matchKeyboardShortcut({ key: 'f' }, DEFAULT_GRAPH_SHORTCUTS)?.command
    ).toBe('fitSelected')
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey'])
      expect(
        matchKeyboardShortcut(
          { key: 'f', [modifier]: true },
          DEFAULT_GRAPH_SHORTCUTS
        )
      ).toBeNull()
    expect(
      matchKeyboardShortcut({ key: 'F' }, DEFAULT_GRAPH_SHORTCUTS)
    ).toBeNull()
    expect(matchKeyboardShortcut({ key: 'f' }, [])).toBeNull()
    expect(
      matchKeyboardShortcut({ key: 'f' }, DEFAULT_GRAPH_SHORTCUTS, {
        enabled: false
      })
    ).toBeNull()
    const custom = {
      key: 'k',
      ctrlKey: true,
      command: 'inspect',
      preventDefault: false
    }
    expect(matchKeyboardShortcut({ key: 'k', ctrlKey: true }, [custom])).toBe(
      custom
    )
  })
  it('ignores editable/composing/already handled events and leaves Tab alone', () => {
    for (const flag of ['editable', 'isComposing', 'defaultPrevented'])
      expect(
        matchKeyboardShortcut(
          { key: ' ', [flag]: true },
          DEFAULT_GRAPH_SHORTCUTS
        )
      ).toBeNull()
    expect(
      matchKeyboardShortcut(
        { key: ' ', editable: true },
        DEFAULT_GRAPH_SHORTCUTS,
        { allowEditable: true }
      )?.command
    ).toBe('toggleFocusedSelection')
    expect(
      matchKeyboardShortcut({ key: 'Tab' }, DEFAULT_GRAPH_SHORTCUTS)
    ).toBeNull()
  })
})
