import type { GraphId, GraphNode, RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  createGroupBackgroundLayer,
  type GraphViewGroup
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  frameGroupInventory,
  packGroupInventory,
  type PackedGroupLayout
} from './packed-group-layout.js'

function packedPaint(
  context: CanvasRenderingContext2D,
  layout: PackedGroupLayout,
  width: number,
  height: number,
  showLabels: boolean,
  selectedId: GraphId | undefined,
  scoped: boolean
) {
  const frame = frameGroupInventory(layout, width, height)
  if (frame.scale === 0) return

  context.font = '12px system-ui'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const colors = ['#d7edfa', '#c9e9e5', '#e1e4fb']

  function disk(
    x: number,
    y: number,
    radius: number,
    fill: string,
    dashed: boolean,
    selected = false
  ) {
    context.beginPath()
    context.arc(x, y, radius, 0, Math.PI * 2)
    context.fillStyle = fill
    context.fill()
    context.strokeStyle = selected ? '#9a3412' : '#315473'
    context.lineWidth = selected ? 3 : 1
    context.setLineDash(dashed ? [3, 2] : [])
    context.stroke()
  }

  function draw(
    container: PackedGroupLayout,
    x: number,
    y: number,
    depth: number
  ) {
    for (const circle of container.circles) {
      const { x: cx, y: cy, radius } = frame.project(circle, x, y)
      const isGroup = circle.kind === 'group'
      disk(
        cx,
        cy,
        radius,
        isGroup ? colors[depth % colors.length] : '#f8fcff',
        isGroup && circle.memberCount === 0,
        circle.kind === 'node' && circle.id === selectedId
      )
      if (isGroup) draw(circle.layout, cx, cy, depth + 1)
      if (!showLabels || radius < 10) continue

      const hasChildren = isGroup && circle.layout.circles.length > 0
      const textY = hasChildren ? cy - radius + 13 : cy
      // Reserve the whole label strip inside the boundary and above children.
      const room = hasChildren
        ? 2 * Math.sqrt(radius ** 2 - (radius - 6) ** 2) - 4
        : radius * 1.65
      if (
        hasChildren &&
        circle.layout.circles.some(
          (child) => (child.y - child.radius) * frame.scale + radius < 22
        )
      )
        continue
      if (context.measureText(circle.label).width > room) continue
      context.fillStyle = '#102a43'
      context.fillText(circle.label, cx, textY)
    }
  }

  if (scoped)
    disk(
      width / 2,
      height / 2,
      layout.radius * frame.scale,
      '#edf6fc',
      layout.memberCount === 0
    )
  draw(layout, width / 2, height / 2, 0)
}

/** An opt-in inventory view for a host-owned graph and its existing groups. */
export function mountPackedGroups<N, E>(
  host: HTMLElement,
  options: {
    graph: RawGraph<N, E>
    groups: readonly GraphViewGroup[]
    weight?: (node: GraphNode<N>) => number
  }
) {
  const { graph, groups, weight } = options
  const renderer = new CanvasGraphRenderer<N, E>()
  const engine = createGraphEngine({ graph, renderer, viewGroups: { groups } })
  const nodes = engine.snapshot().nodes
  const weighted = packGroupInventory(nodes, groups, weight)
  const unweighted = weight
    ? packGroupInventory(nodes, groups, weight, false)
    : weighted
  let packed = false
  let layout = weighted
  let path: string[] = []
  let selectedId: GraphId | undefined

  host.innerHTML = `
    <div class="catalog-controls" role="group" aria-label="Inventory view">
      <button type="button" data-view="topology" aria-pressed="true">Grouped topology</button>
      <button type="button" data-view="packed" aria-pressed="false">Packed circles</button>
    </div>
    <div class="catalog-preview catalog-canvas" data-surface role="region" aria-label="Grouped topology"
      style="width: 100%; height: clamp(15rem, 50vh, 28rem); position: relative"></div>
    <div data-controls hidden>
      <div class="catalog-controls">
        <button type="button" data-back>Back one group</button>
        <button type="button" data-reset>Reset to overview</button>
        <label><input type="checkbox" data-weights checked> Size by inventory weight</label>
        <label><input type="checkbox" data-labels checked> Show circle labels</label>
      </div>
      <h2 data-scope tabindex="-1"></h2>
      <p data-count></p>
      <ul data-items aria-label="Items in this group"></ul>
    </div>
    <p data-selection role="status"></p>
  `
  const surface = host.querySelector<HTMLElement>('[data-surface]')!
  const topologyButton = host.querySelector<HTMLButtonElement>(
    '[data-view=topology]'
  )!
  const packedButton =
    host.querySelector<HTMLButtonElement>('[data-view=packed]')!
  const controls = host.querySelector<HTMLElement>('[data-controls]')!
  const backButton = host.querySelector<HTMLButtonElement>('[data-back]')!
  const resetButton = host.querySelector<HTMLButtonElement>('[data-reset]')!
  const weightToggle = host.querySelector<HTMLInputElement>('[data-weights]')!
  const labelsToggle = host.querySelector<HTMLInputElement>('[data-labels]')!
  const heading = host.querySelector<HTMLElement>('[data-scope]')!
  const count = host.querySelector<HTMLElement>('[data-count]')!
  const items = host.querySelector<HTMLElement>('[data-items]')!
  const selection = host.querySelector<HTMLElement>('[data-selection]')!
  const itemButtons = new Map<string, HTMLButtonElement>()
  const sourceById = new Map(nodes.map((node) => [node.id, node]))
  const events = new AbortController()
  if (!weight) weightToggle.disabled = true

  function scope() {
    let current = layout
    const trail = ['Inventory']
    for (const id of path) {
      const group = current.circles.find(
        (circle) => circle.kind === 'group' && circle.id === id
      )
      if (group?.kind !== 'group') break
      trail.push(group.label)
      current = group.layout
    }
    return { current, trail }
  }

  const topologyLayer = renderer.addLayer(
    createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
  )
  const inventoryLayer = renderer.addLayer(
    {
      id: 'packed-inventory',
      type: 'canvas',
      coordinates: 'screen',
      draw(context, { viewport }) {
        packedPaint(
          context,
          scope().current,
          viewport.width,
          viewport.height,
          labelsToggle.checked,
          selectedId,
          path.length > 0
        )
      }
    },
    { enabled: false }
  )
  engine.mount(surface)
  engine.fitToView({ extent: 'rendered', padding: 24 })

  function showSelection() {
    const node =
      selectedId === undefined ? undefined : sourceById.get(selectedId)
    selection.textContent = node
      ? `Selected ${node.label ?? node.id} (source ID ${node.id}).`
      : ''
  }

  function renderScope() {
    const { current, trail } = scope()
    heading.textContent = trail.join(' / ')
    count.textContent = current.memberCount
      ? `${current.memberCount} inventory items, including nested groups.`
      : path.length
        ? 'This group contains no inventory items.'
        : 'No grouped inventory items.'
    backButton.disabled = path.length === 0
    itemButtons.clear()
    items.replaceChildren()
    for (const circle of current.circles) {
      const row = host.ownerDocument.createElement('li')
      const button = host.ownerDocument.createElement('button')
      button.type = 'button'
      button.textContent = circle.label
      if (circle.kind === 'group') {
        itemButtons.set(circle.id, button)
        button.onclick = () => enter(circle.id)
        row.append(button, ` · ${circle.memberCount} items`)
      } else {
        button.dataset.sourceId = String(circle.id)
        button.setAttribute('aria-pressed', String(circle.id === selectedId))
        button.onclick = () => select(circle.id)
        row.append(
          button,
          ` · ID ${circle.id} · weight ${circle.weight}`,
          circle.minimumSize ? ' · minimum-size circle' : ''
        )
      }
      items.append(row)
    }
  }

  function setMode(next: boolean) {
    packed = next
    path = []
    controls.hidden = !packed
    topologyButton.setAttribute('aria-pressed', String(!packed))
    packedButton.setAttribute('aria-pressed', String(packed))
    surface.setAttribute(
      'aria-label',
      packed ? 'Packed inventory circles' : 'Grouped topology'
    )
    // Filter only the renderer-facing view. The circles are derived separately
    // from the source snapshot, so scope and fit never write source positions.
    engine.setViewFilters(
      packed
        ? [
            {
              id: 'packed-inventory-surface',
              kind: 'node-filter',
              predicate: () => false
            }
          ]
        : []
    )
    if (packed) {
      topologyLayer.disable()
      inventoryLayer.enable()
      renderScope()
      heading.focus()
    } else {
      inventoryLayer.disable()
      topologyLayer.enable()
      engine.setInteractionState({
        selectedNodeIds: selectedId === undefined ? [] : [selectedId]
      })
      topologyButton.focus()
    }
    engine.render()
  }

  function enter(id: string) {
    path.push(id)
    renderScope()
    heading.focus()
    engine.render()
  }

  function back() {
    const id = path.pop()
    if (id === undefined) return
    renderScope()
    itemButtons.get(id)?.focus()
    engine.render()
  }

  function select(id: GraphId) {
    selectedId = id
    items.querySelectorAll('button[data-source-id]').forEach((button) => {
      button.setAttribute(
        'aria-pressed',
        String(button.getAttribute('data-source-id') === String(id))
      )
    })
    showSelection()
    engine.render()
  }

  const listeners = { signal: events.signal }
  topologyButton.addEventListener(
    'click',
    () => {
      if (packed) setMode(false)
    },
    listeners
  )
  packedButton.addEventListener(
    'click',
    () => {
      if (!packed) setMode(true)
    },
    listeners
  )
  backButton.addEventListener('click', back, listeners)
  resetButton.addEventListener(
    'click',
    () => {
      path = []
      renderScope()
      heading.focus()
      engine.render()
    },
    listeners
  )
  weightToggle.addEventListener(
    'change',
    () => {
      layout = weightToggle.checked ? weighted : unweighted
      renderScope()
      engine.render()
    },
    listeners
  )
  labelsToggle.addEventListener('change', () => engine.render(), listeners)

  surface.addEventListener(
    'click',
    (event) => {
      if (!packed) return
      const { current } = scope()
      const { width, height } = engine.getViewport()
      const frame = frameGroupInventory(current, width, height)
      if (frame.scale === 0) return
      const bounds = surface.getBoundingClientRect()
      const x = event.clientX - bounds.left - surface.clientLeft
      const y = event.clientY - bounds.top - surface.clientTop
      const hit = current.circles.find((circle) => {
        const point = frame.project(circle)
        return Math.hypot(x - point.x, y - point.y) <= point.radius
      })
      if (hit?.kind === 'group') enter(hit.id)
      if (hit?.kind === 'node') select(hit.id)
    },
    listeners
  )

  host.addEventListener(
    'keydown',
    (event) => {
      if (!packed || event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      if (path.length) back()
      else setMode(false)
    },
    listeners
  )

  return {
    sourceSnapshot: () => engine.snapshot(),
    destroy() {
      events.abort()
      engine.destroy()
      host.replaceChildren()
    }
  }
}
