import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphInput,
  isGraphInputTarget
} from '@graphspotlight/interactions'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

export type LabelEditorReport = {
  message: string
  gatewayLabel: string
  version: number
  zoom: number
}

// Mount on a sized, position:relative graph surface with tabIndex=0.
export function mountInlineNodeLabels(
  host: HTMLElement,
  publish: (report: LabelEditorReport) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'gateway', label: 'Gateway', position: { x: -75, y: 0 } },
        { id: 'archive', label: 'Archive', position: { x: 75, y: 0 } }
      ],
      edges: [{ id: 'route', source: 'gateway', target: 'archive' }]
    },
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
    const gateway = engine.store.getNode('gateway')
    publish({
      message,
      gatewayLabel: gateway ? (gateway.label ?? 'Unlabeled') : 'Removed',
      version: engine.store.getVersion(),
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

  function placeEditor() {
    if (!editor) return
    if (!engine.store.getNode(editor.id)) {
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
    close(true)
    if (draft === (current.label ?? '') || label === current.label) {
      report('Label unchanged.')
      return
    }
    // Conservative compare-and-apply for a synchronous local store. A source
    // replacement can reuse the same ID and label, so compare the version too.
    if (engine.store.getVersion() !== current.version) {
      report(
        'Conflict. The host graph changed. Reopen the editor and try again.'
      )
      return
    }
    if (!visibleAnchor(current.id)) {
      report('Node no longer visible or focused. Draft discarded.')
      return
    }
    const result = engine.store.applyBatch([
      { type: 'update-node-label', id: current.id, label }
    ])
    report(result.ok ? 'Label saved.' : 'The store rejected the label change.')
  }

  function open(opener: HTMLElement) {
    const focused = engine.pickFocused()
    const node =
      focused?.type === 'node' && engine.store.getNode(focused.nodeId)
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
    // Some browsers do not focus a clicked button. Keep the active editor
    // focused until its click handler runs, while preserving keyboard Tab.
    actions.addEventListener('mousedown', (event) => {
      if (event.button === 0) event.preventDefault()
    })
    actions.append(saveButton, ' ', cancelButton)
    panel.append(input, actions)

    const current = {
      id: node.id,
      label: node.label,
      version: engine.store.getVersion(),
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
      if (pick?.type !== 'node' || !engine.store.getNode(pick.nodeId)) return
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
        event.target === host &&
        event.key === 'F2' &&
        !event.repeat &&
        open(host)
      ) {
        event.preventDefault()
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
      const node = engine.store.getNode('gateway')
      if (!node) return
      engine.store.applyBatch([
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
      engine.store.removeNode('gateway')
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
