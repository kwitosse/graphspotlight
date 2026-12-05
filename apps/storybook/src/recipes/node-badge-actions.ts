import type { GraphId } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  type HtmlGraphLayer,
  type RenderNode
} from '@graphspotlight/renderer'
import './node-badge-actions.css'

const actions = [
  { id: 'alerts', label: 'Alerts', symbol: '!', hint: 'Inspect active alerts' },
  { id: 'checks', label: 'Checks', symbol: '✓', hint: 'Inspect passing checks' }
] as const
type Action = (typeof actions)[number]['id']
type StatusData = Record<Action, { count: number; detail: string }>
type Activate = (id: GraphId, action: Action) => void

// DOM ids belong to this document. Callback identity is the pair (node id, action).
let nextTooltip = 0
function mountRow(root: HTMLElement, id: GraphId, activate: Activate) {
  const doc = root.ownerDocument
  const row = doc.createElement('div')
  row.className = 'node-status-row'
  row.dataset.nodeId = String(id)
  row.setAttribute('role', 'group')
  const abort = new AbortController()
  const controls = actions.map(({ id: action, label, symbol, hint }) => {
    const slot = doc.createElement('span')
    const button = doc.createElement('button')
    const tip = doc.createElement('span')
    slot.className = 'node-status-slot'
    button.type = 'button'
    button.dataset.actionId = action
    tip.className = 'node-status-tip'
    tip.id = 'node-status-tip-' + ++nextTooltip
    tip.setAttribute('role', 'tooltip')
    tip.textContent = hint
    button.setAttribute('aria-describedby', tip.id)
    button.addEventListener('click', () => activate(id, action), {
      signal: abort.signal
    })
    function show() {
      delete slot.dataset.dismissed
    }
    slot.addEventListener('pointerenter', show)
    button.addEventListener('focus', show)
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        slot.dataset.dismissed = 'true'
        event.stopPropagation()
      }
    })
    slot.append(button, tip)
    row.append(slot)
    return { action, button, label, symbol }
  })
  root.append(row)
  return {
    row,
    update(name: string, data: StatusData, compact: boolean) {
      row.setAttribute('aria-label', name + ' status')
      row.dataset.compact = String(compact)
      for (const { action, button, label, symbol } of controls) {
        const count = data[action].count
        const unit = count === 1 ? label.slice(0, -1) : label
        const text = compact ? symbol + ' ' + count : count + ' ' + unit
        if (button.textContent !== text) button.textContent = text
        button.setAttribute(
          'aria-label',
          name + ', ' + count + ' ' + unit.toLowerCase()
        )
      }
    },
    dispose() {
      abort.abort()
      row.remove()
    }
  }
}

function badgeLayer(
  host: HTMLElement,
  activate: Activate
): HtmlGraphLayer<StatusData> {
  const rows = new Map<RenderNode['key'], ReturnType<typeof mountRow>>()
  return {
    id: 'service-status-actions',
    type: 'html',
    coordinates: 'screen',
    input: 'exclusive',
    wheel: 'graph',
    mount(root, context) {
      root.style.pointerEvents = 'none'
      context.onCleanup(() => {
        for (const entry of rows.values()) entry.dispose()
        rows.clear()
      })
    },
    update(root, { snapshot, viewport, worldToScreen }) {
      const visible = new Set<RenderNode['key']>()
      for (const node of snapshot.nodes) {
        if (!node.data || !node.style.visible || node.style.opacity <= 0)
          continue
        const { x, y } = worldToScreen(node.position)
        if (x < 0 || y < 0 || x > viewport.width || y > viewport.height)
          continue
        visible.add(node.key)
        const entry = rows.get(node.key) ?? mountRow(root, node.id, activate)
        rows.set(node.key, entry)
        const compact = node.size.width * viewport.zoom < 155
        const halfHeight = (node.size.height * viewport.zoom) / 2
        // At small sizes the whole row sits outside the body, leaving its center pickable.
        const above = y - halfHeight - (compact ? 34 : 16)
        entry.row.dataset.tipBelow = String(above < 28)
        entry.row.style.top = (above >= 0 ? above : y + halfHeight) + 'px'
        entry.row.style.left = x + 'px'
        entry.update(node.label ?? String(node.id), node.data, compact)
      }
      for (const [key, entry] of rows) {
        if (visible.has(key)) continue
        if (entry.row.contains(root.ownerDocument.activeElement))
          host.focus({ preventScroll: true })
        entry.dispose()
        rows.delete(key)
      }
    }
  }
}

const gateway: StatusData = {
  alerts: { count: 2, detail: 'Certificate expiry and queue lag' },
  checks: { count: 3, detail: 'DNS, TLS and health endpoint passed' }
}
const worker: StatusData = {
  alerts: { count: 1, detail: 'Retry queue stalled' },
  checks: { count: 2, detail: 'Heartbeat and storage passed' }
}
export function mountNodeBadgeActions(
  host: HTMLElement,
  publish: (message: string) => void,
  onGesture: (message: string) => void
) {
  const renderer = new CanvasGraphRenderer<StatusData>()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        {
          id: 'gateway',
          label: 'Gateway',
          data: gateway,
          position: { x: 0, y: -42 }
        },
        {
          id: 'worker',
          label: 'Worker',
          data: worker,
          position: { x: Math.min(144, host.clientWidth / 5), y: 35 }
        }
      ],
      edges: [{ id: 'jobs', source: 'gateway', target: 'worker' }]
    },
    theme: {
      backgroundColor: '#f1f5f9',
      node: { fill: '#dbeafe', stroke: '#264563', shape: 'square' },
      label: { fill: '#142c48' }
    }
  })
  engine.mount(host)
  engine.updateNodeMeasurements(
    ['gateway', 'worker'].map((id) => ({ id, width: 240, height: 52 }))
  )
  renderer.addLayer(
    badgeLayer(host, (id, action) => {
      const data = engine.store.getNode(id)?.data
      if (data)
        publish(String(id) + ' / ' + action + ' — ' + data[action].detail)
    })
  )
  const detach = attachGraphInput(host, engine, renderer, {
    onSelectionChange({ selectedNodeIds, selectedEdgeIds }) {
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds,
        selectedEdgeIds
      })
      onGesture('Selected ' + (selectedNodeIds.join(', ') || 'no node'))
    },
    onDragStart({ nodeId }) {
      onGesture('Dragging ' + String(nodeId))
    }
  })
  let small = false
  let hidden = false
  let refreshed = false
  return {
    zoom(value: number) {
      engine.setViewport({ zoom: value })
    },
    toggleSize() {
      small = !small
      engine.updateNodeMeasurements([
        { id: 'gateway', width: small ? 65 : 240, height: small ? 36 : 52 }
      ])
    },
    toggleFilter() {
      hidden = !hidden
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
    refresh() {
      refreshed = !refreshed
      engine.store.updateNodeData(
        'gateway',
        refreshed
          ? { ...gateway, alerts: { count: 1, detail: 'Queue lag persists' } }
          : gateway
      )
    },
    inspectExport() {
      engine.render()
      const png = renderer.exportImage({ scope: 'viewport', pixelRatio: 1 })
      const svg = renderer.exportSvg({ scope: 'viewport' })
      publish(
        'PNG (' +
          png.width +
          ' × ' +
          png.height +
          ') omits ' +
          png.omittedLayerIds?.join(', ') +
          '. SVG omits ' +
          svg.omittedLayerIds.join(', ') +
          '.'
      )
    },
    destroy() {
      detach()
      engine.destroy()
    }
  }
}
