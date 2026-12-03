import {
  createGraphStore,
  GraphError,
  type GraphId
} from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  focusToInteractionRenderState,
  isGraphInputTarget,
  moveFocus
} from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  worldToScreen,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

export type LabelEditorReport = {
  message: string
  gatewayLabel: string
  version: number
  zoom: number
}

class LabelEditorCanvas extends CanvasGraphRenderer {
  latest?: RenderSnapshot

  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(snapshot, frame)
    this.latest = snapshot
  }
}

// Mount on a sized, position:relative graph surface with tabIndex=0.
// Pass a host-owned store to use the same editor with application data.
export function mountInlineNodeLabels(
  host: HTMLElement,
  publish: (report: LabelEditorReport) => void,
  store = createGraphStore({
    nodes: [
      { id: 'gateway', label: 'Gateway', position: { x: -75, y: 0 } },
      { id: 'archive', label: 'Archive', position: { x: 75, y: 0 } }
    ],
    edges: [{ id: 'route', source: 'gateway', target: 'archive' }]
  })
) {
  const renderer = new LabelEditorCanvas()
  const engine = createGraphEngine({
    renderer,
    store,
    theme: { node: { radius: 22, fill: '#dceafe', stroke: '#253a6a' } }
  })
  engine.mount(host)
  engine.setInteractionState({ focusedNodeId: 'gateway' })

  const doc = host.ownerDocument
  let message = 'Focus the graph and press F2, or double-click a node.'
  let editor:
    | {
        id: GraphId
        label: string | undefined
        version: number
        panel: HTMLDivElement
        input: HTMLInputElement
        opener: HTMLElement
        composing: boolean
      }
    | undefined

  function report(next = message) {
    message = next
    const gateway = store.getNode('gateway')
    publish({
      message,
      gatewayLabel: gateway ? (gateway.label ?? 'Unlabeled') : 'Removed',
      version: store.getVersion(),
      zoom: engine.getViewport().zoom
    })
  }

  function close(restoreFocus: boolean) {
    const current = editor
    if (!current) return
    editor = undefined
    const hadFocus = current.panel.contains(doc.activeElement)
    current.panel.remove()
    if (restoreFocus && hadFocus) {
      const target = current.opener.isConnected ? current.opener : host
      target.focus({ preventScroll: true })
    }
  }

  function cancel(reason: string, restoreFocus = true) {
    close(restoreFocus)
    report(reason)
  }

  function visibleAnchor(id: GraphId) {
    const anchor = engine.pickFocused()
    return anchor?.type === 'node' && anchor.nodeId === id ? anchor : null
  }

  function moveNodeFocus(direction: 'next' | 'previous') {
    if (engine.getViewState().status !== 'current') return false
    // Resolve pending graph and viewport changes before choosing a target.
    // The render snapshot includes positions and visibility resolved by the engine.
    engine.render()
    const snapshot = renderer.latest
    if (!snapshot) return false
    const { nodes, viewport } = snapshot
    const visible = nodes.flatMap(({ id, position, style }) => {
      if (!style.visible || style.opacity <= 0 || !store.getNode(id)) return []
      const { x, y } = worldToScreen(viewport, position)
      return x >= 0 && x < viewport.width && y >= 0 && y < viewport.height
        ? [{ type: 'node' as const, nodeId: id }]
        : []
    })
    const interaction = engine.getInteractionState()
    const id = interaction.focusedNodeId
    const next = moveFocus(
      id === null ? null : { type: 'node', nodeId: id },
      visible,
      direction
    )
    if (next?.type !== 'node') return false
    engine.setInteractionState(focusToInteractionRenderState(next, interaction))
    if (!visibleAnchor(next.nodeId)) {
      engine.setInteractionState(interaction)
      return false
    }
    const label = store.getNode(next.nodeId)?.label || next.nodeId
    report(`Focused ${label}. Press F2 to edit its label.`)
    return true
  }

  function placeEditor() {
    if (!editor) return
    if (!store.getNode(editor.id)) {
      cancel('Node removed. Draft discarded.')
      return
    }
    const anchor = visibleAnchor(editor.id)
    if (!anchor) {
      cancel('Node no longer visible or focused. Draft discarded.')
      return
    }
    const { panel } = editor
    const { x, y } = anchor.screenPoint
    const left = Math.min(
      Math.max(4, x - panel.offsetWidth / 2),
      Math.max(4, host.clientWidth - panel.offsetWidth - 4)
    )
    const offset = (anchor.node.size.height * engine.getViewport().zoom) / 2 + 6
    const roomBelow = host.clientHeight - panel.offsetHeight - 4
    const top =
      y + offset <= roomBelow ? y + offset : y - offset - panel.offsetHeight
    panel.style.left = `${left}px`
    panel.style.top = `${Math.max(4, top)}px`
  }

  function save() {
    const current = editor
    if (!current || current.composing) return
    placeEditor()
    if (editor !== current) return
    const draft = current.input.value
    const label = draft.trim() || undefined
    if (draft === (current.label ?? '') || label === current.label) {
      cancel('Label unchanged.')
      return
    }
    // Conservative compare-and-apply for a synchronous local store. A source
    // replacement can reuse the same ID and label, so compare the version too.
    if (store.getVersion() !== current.version) {
      cancel(
        'Conflict. The host graph changed. Reopen the editor and try again.'
      )
      return
    }
    try {
      store.applyBatch([{ type: 'update-node-label', id: current.id, label }])
    } catch (error) {
      // A listener can throw after a batch commits. Ask the reader to verify
      // the store when its version moved, rather than claiming rejection.
      if (store.getVersion() !== current.version) {
        cancel(
          'The store changed during the save. Reopen the editor to check the label.'
        )
      } else {
        const reason = error instanceof GraphError ? ` ${error.message}` : ''
        report(
          `The store rejected the label change.${reason} Edit the draft and try again.`
        )
      }
      return
    }
    close(true)
    report('Label saved.')
  }

  function open(opener: HTMLElement) {
    const focused = engine.pickFocused()
    const node = focused?.type === 'node' && store.getNode(focused.nodeId)
    if (!node) {
      report('Focus a visible node to edit its label.')
      return false
    }
    close(false)
    const panel = doc.createElement('div')
    panel.setAttribute('role', 'group')
    panel.setAttribute('aria-label', 'Node label editor')
    Object.assign(panel.style, {
      position: 'absolute',
      zIndex: '1',
      width: 'min(14rem, calc(100% - 8px))',
      boxSizing: 'border-box',
      display: 'grid',
      gap: '0.35rem',
      padding: '0.5rem',
      background: 'Canvas',
      color: 'CanvasText',
      border: '1px solid GrayText',
      borderRadius: '0.4rem'
    })
    const input = doc.createElement('input')
    input.type = 'text'
    input.setAttribute('aria-label', `Label for ${node.label || node.id}`)
    input.value = node.label ?? ''
    input.style.minWidth = '0'
    const actions = doc.createElement('div')
    const saveButton = doc.createElement('button')
    saveButton.type = 'button'
    saveButton.textContent = 'Save label'
    saveButton.addEventListener('click', save)
    const cancelButton = doc.createElement('button')
    cancelButton.type = 'button'
    cancelButton.textContent = 'Discard'
    cancelButton.addEventListener('click', () => cancel('Draft discarded.'))
    // Padding has no focus target, and some browsers do not focus clicked
    // buttons. Keep focus inside the editor without intercepting input clicks.
    panel.addEventListener('mousedown', (event) => {
      if (event.button === 0 && event.target !== input) event.preventDefault()
    })
    actions.append(saveButton, ' ', cancelButton)
    panel.append(input, actions)

    const current = {
      id: node.id,
      label: node.label,
      version: store.getVersion(),
      input,
      panel,
      opener,
      composing: false
    }
    input.addEventListener('compositionstart', () => (current.composing = true))
    input.addEventListener('compositionend', () => (current.composing = false))
    panel.addEventListener('keydown', (event) => {
      event.stopPropagation()
      if (current.composing || event.isComposing || event.keyCode === 229)
        return
      if (event.key === 'Escape') {
        event.preventDefault()
        cancel('Draft discarded.')
      } else if (event.key === 'Enter' && event.target === input) {
        event.preventDefault()
        save()
      }
    })
    panel.addEventListener('focusout', (event) => {
      if (
        editor === current &&
        !panel.contains(event.relatedTarget as Node | null)
      ) {
        // Preserve the browser's Tab order and the clicked control's focus.
        cancel('Draft discarded.', false)
      }
    })
    host.append(panel)
    editor = current
    placeEditor()
    input.focus({ preventScroll: true })
    input.select()
    report('Editing node label.')
    return true
  }

  const input = attachGraphInput(host, engine, renderer, {
    policy: { doubleClickZoom: 1.5, doubleClickZoomDurationMs: 120 },
    onClick(pick) {
      if (pick?.type === 'node') {
        engine.setInteractionState({
          focusedNodeId: pick.nodeId,
          focusedEdgeId: null
        })
      }
    },
    onViewportChange: () => report()
  })
  const listeners = new AbortController()
  const { signal } = listeners
  host.addEventListener(
    'dblclick',
    (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        !isGraphInputTarget(host, event.target)
      )
        return
      const bounds = host.getBoundingClientRect()
      const pick = engine.pick({
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top
      })
      if (pick?.type !== 'node' || !store.getNode(pick.nodeId)) return
      engine.setInteractionState({
        focusedNodeId: pick.nodeId,
        focusedEdgeId: null
      })
      // The SDK's bubbling dblclick handler checks defaultPrevented. Leave
      // background clicks alone so its existing zoom behavior still runs.
      if (open(host)) event.preventDefault()
    },
    { capture: true, signal }
  )
  host.addEventListener(
    'keydown',
    (event) => {
      if (
        event.target !== host ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (moveNodeFocus(event.key === 'ArrowRight' ? 'next' : 'previous'))
          event.preventDefault()
      } else if (event.key === 'F2' && !event.repeat) {
        if (!engine.pickFocused()) moveNodeFocus('next')
        if (open(host)) event.preventDefault()
      }
    },
    { signal }
  )

  const stopStore = engine.on('graph:changed', () => {
    placeEditor()
    report()
  })
  const stopView = engine.onLifecycle('view:changed', placeEditor)
  const stopRender = engine.onLifecycle('render:after', placeEditor)
  report()

  // These host actions let the story exercise concurrent updates explicitly.
  return {
    open,
    isEditing: () => editor !== undefined,
    renameGateway() {
      const node = store.getNode('gateway')
      if (!node) return
      store.applyBatch([
        {
          type: 'update-node-label',
          id: node.id,
          label:
            node.label === 'Operations gateway'
              ? 'Gateway'
              : 'Operations gateway'
        }
      ])
    },
    hideGateway(hidden: boolean) {
      engine.setViewFilters(
        hidden
          ? [
              {
                id: 'hide-gateway',
                kind: 'node-filter',
                predicate: (node) => node.id !== 'gateway'
              }
            ]
          : []
      )
    },
    removeGateway() {
      store.removeNode('gateway')
    },
    dispose() {
      listeners.abort()
      close(false)
      stopStore()
      stopView()
      stopRender()
      input()
      engine.destroy()
    }
  }
}
