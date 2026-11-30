import type { GraphEngine } from '@graphspotlight/engine'
import {
  createFocusState,
  moveFocus,
  reconcileFocus,
  focusToInteractionRenderState,
  matchKeyboardShortcut,
  DEFAULT_GRAPH_SHORTCUTS,
  focusViewportOnNodes,
  createSelectionState,
  toggleSelection,
  type FocusTarget,
  type SelectionState
} from '@graphspotlight/interactions'

/** Example policy shared by vanilla and React, deliberately outside the library. */
export function attachKeyboardDemo(
  host: HTMLElement,
  engine: GraphEngine,
  setSelection?: (selection: SelectionState) => void,
  surface = host
): () => void {
  let focus = createFocusState()
  const panel = document.createElement('div')
  panel.className = 'keyboard-panel'
  panel.innerHTML =
    '<label><input type="checkbox" checked data-keyboard-enabled> Keyboard shortcuts</label> <label>Navigate <select aria-label="Keyboard item kind"><option value="node">Nodes</option><option value="edge">Edges</option></select></label> <label>Filter IDs <input aria-label="Keyboard ID filter"></label><p>Focus graph, then arrows to navigate; Space toggles selection; Enter fits focus; f fits selection; Escape clears selection; Shift+Escape clears focus. Tab leaves the graph.</p><output aria-live="polite" data-focus-status>No focused item</output>'
  host.after(panel)
  host.tabIndex = 0
  host.style.outlineOffset = '3px'
  const enabled = panel.querySelector<HTMLInputElement>(
    '[data-keyboard-enabled]'
  )!
  const kind = panel.querySelector<HTMLSelectElement>('select')!
  const filter = panel.querySelector<HTMLInputElement>(
    '[aria-label="Keyboard ID filter"]'
  )!
  const status = panel.querySelector<HTMLOutputElement>('output')!
  const shortcuts = [
    ...DEFAULT_GRAPH_SHORTCUTS.map((shortcut) => ({
      ...shortcut,
      command:
        shortcut.command === 'focusNextNode'
          ? 'focusNextItem'
          : shortcut.command === 'focusPreviousNode'
            ? 'focusPreviousItem'
            : shortcut.command
    })),
    {
      command: 'clearFocus',
      key: 'Escape',
      shiftKey: true,
      preventDefault: true
    }
  ]
  function visible(): Exclude<FocusTarget, null>[] {
    const graph = engine.snapshot()
    return kind.value === 'node'
      ? graph.nodes
          .filter((n) => String(n.id).includes(filter.value))
          .map((n) => ({ type: 'node', nodeId: n.id }))
      : graph.edges
          .filter((e) => String(e.id).includes(filter.value))
          .map((e) => ({ type: 'edge', edgeId: e.id }))
  }
  function update(): void {
    focus = reconcileFocus(focus, visible())
    engine.setInteractionState(
      focusToInteractionRenderState(focus, engine.getInteractionState())
    )
    status.textContent = focus
      ? `Focused ${focus.type} ${String(focus.type === 'node' ? focus.nodeId : focus.edgeId)}`
      : 'No focused item'
    host.dataset.focus = focus
      ? `${focus.type}:${String(focus.type === 'node' ? focus.nodeId : focus.edgeId)}`
      : ''
    const interaction = engine.getInteractionState()
    host.dataset.keyboardSelection = [
      ...interaction.selectedNodeIds,
      ...interaction.selectedEdgeIds
    ]
      .map(String)
      .join(',')
  }
  function onKey(event: KeyboardEvent): void {
    // The app owns editor/shadow-DOM policy; the pure matcher receives a boolean.
    const editable = event
      .composedPath()
      .some(
        (target) =>
          target instanceof HTMLElement &&
          (target.isContentEditable ||
            target.matches('input,textarea,select,[role="textbox"]'))
      )
    if (event.target !== host && event.target !== surface && !editable) return
    const match = matchKeyboardShortcut(
      {
        key: event.key,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        editable,
        isComposing: event.isComposing,
        defaultPrevented: event.defaultPrevented
      },
      shortcuts,
      { enabled: enabled.checked }
    )
    if (!match) return
    focus = reconcileFocus(focus, visible())
    const state = engine.getInteractionState()
    switch (match.command) {
      case 'focusNextItem':
        focus = moveFocus(focus, visible())
        break
      case 'focusPreviousItem':
        focus = moveFocus(focus, visible(), 'previous')
        break
      case 'clearFocus':
        focus = null
        break
      case 'clearSelection':
        select(createSelectionState())
        break
      case 'toggleFocusedSelection':
        if (!focus) return
        select(toggleSelection(createSelectionState(state), focus).state)
        break
      case 'fitFocused':
      case 'fitSelected': {
        const graph = engine.snapshot()
        const nodeIds =
          match.command === 'fitSelected'
            ? state.selectedNodeIds
            : focus?.type === 'node'
              ? [focus.nodeId]
              : []
        const edgeIds =
          match.command === 'fitSelected'
            ? state.selectedEdgeIds
            : focus?.type === 'edge'
              ? [focus.edgeId]
              : []
        const keys = new Set(nodeIds.map(String))
        for (const edge of graph.edges)
          if (edgeIds.some((id) => String(id) === edge.key)) {
            keys.add(edge.sourceKey)
            keys.add(edge.targetKey)
          }
        const nodes = graph.nodes
          .filter((node) => keys.has(node.key))
          .flatMap((node) =>
            node.position ? [{ position: node.position, radius: 24 }] : []
          )
        if (!nodes.length) return
        engine.setViewport(
          focusViewportOnNodes(engine.getViewport(), nodes, { padding: 56 })
            .viewport
        )
        break
      }
      default:
        return
    }
    if (match.preventDefault) event.preventDefault()
    update()
  }
  function select(selection: SelectionState): void {
    if (setSelection) setSelection(selection)
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: selection.selectedNodeIds,
      selectedEdgeIds: selection.selectedEdgeIds
    })
  }
  host.addEventListener('keydown', onKey)
  kind.addEventListener('change', update)
  filter.addEventListener('input', update)
  const unsubscribe = engine.on('graph:changed', update)
  update()
  return () => {
    unsubscribe()
    host.removeEventListener('keydown', onKey)
    panel.remove()
  }
}
