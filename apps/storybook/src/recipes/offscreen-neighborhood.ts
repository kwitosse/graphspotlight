import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen,
  type HtmlGraphLayer,
  type RenderNode,
  type RenderSnapshot,
  type ScreenPoint,
  type ViewportState
} from '@graphspotlight/renderer'

type Id = RenderNode['id']
type Direction = 'left' | 'right' | 'top' | 'bottom'

interface Neighbor {
  key: RenderNode['key']
  id: Id
  label: string
  edgeIds: Id[]
  point: ScreenPoint
}

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, high))

/** This recipe uses the built-in circle body, including its CSS-pixel stroke. */
export function offscreenNeighbors(
  snapshot: RenderSnapshot,
  anchorId: Id | null
): Neighbor[] {
  const { nodes, edges, viewport } = snapshot
  const visibleBody = (node: RenderNode) =>
    node.style.visible && node.style.opacity > 0
  const anchor = nodes.find((node) => node.id === anchorId && visibleBody(node))
  if (!anchor) return []

  const byKey = new Map(nodes.map((node) => [node.key, node]))
  const neighbors = new Map<RenderNode['key'], Neighbor>()
  for (const edge of edges) {
    if (!edge.style.visible || edge.style.opacity <= 0) continue
    const targetKey =
      edge.sourceKey === anchor.key
        ? edge.targetKey
        : edge.targetKey === anchor.key
          ? edge.sourceKey
          : null
    if (targetKey === null || targetKey === anchor.key) continue

    const known = neighbors.get(targetKey)
    if (known) {
      known.edgeIds.push(edge.id)
      continue
    }
    const target = byKey.get(targetKey)
    if (!target || !visibleBody(target)) continue
    const point = worldToScreen(viewport, target.position)
    const dx = point.x - clamp(point.x, 0, viewport.width)
    const dy = point.y - clamp(point.y, 0, viewport.height)
    const paintedRadius =
      target.radius * viewport.zoom + target.style.strokeWidth / 2
    if (Math.hypot(dx, dy) <= paintedRadius) continue

    neighbors.set(targetKey, {
      key: targetKey,
      id: target.id,
      label: target.label || String(target.id),
      edgeIds: [edge.id],
      point
    })
  }
  return [...neighbors.values()]
}

const margin = 8
const buttonHeight = 44
const gap = 8

interface Hint {
  point: ScreenPoint
  side: Direction
  targets: Neighbor[]
  collective?: true
}

export function placeNeighborHints(
  targets: Neighbor[],
  anchor: ScreenPoint,
  viewport: Pick<ViewportState, 'width' | 'height'>,
  limit: number
) {
  const { width, height } = viewport
  const buttonWidth = Math.min(144, width - 2 * margin)
  const hints: Hint[] = []
  if (limit < 1 || buttonWidth < 44 || height < buttonHeight + 2 * margin)
    return { buttonWidth, hints }

  // Project onto the rectangle of safe button centers, leaving room for focus rings.
  const left = margin + buttonWidth / 2
  const top = margin + buttonHeight / 2
  const right = width - left
  const bottom = height - top
  const anchorInFrame =
    anchor.x >= 0 && anchor.x <= width && anchor.y >= 0 && anchor.y <= height
  const origin = anchorInFrame
    ? { x: clamp(anchor.x, left, right), y: clamp(anchor.y, top, bottom) }
    : { x: width / 2, y: height / 2 }
  const candidates = targets.map<Hint>((target) => {
    const dx = target.point.x - origin.x
    const dy = target.point.y - origin.y
    const tx = dx === 0 ? Infinity : ((dx < 0 ? left : right) - origin.x) / dx
    const ty = dy === 0 ? Infinity : ((dy < 0 ? top : bottom) - origin.y) / dy
    const t = Math.min(tx, ty)
    return {
      point: { x: origin.x + dx * t, y: origin.y + dy * t },
      side: tx <= ty ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom',
      targets: [target]
    }
  })
  const overlaps = (a: Hint, b: Hint) =>
    Math.abs(a.point.x - b.point.x) < buttonWidth + gap &&
    Math.abs(a.point.y - b.point.y) < buttonHeight + gap

  let omitted: Hint | undefined
  for (const candidate of candidates) {
    if (
      hints.length >= limit ||
      hints.some((hint) => overlaps(hint, candidate))
    )
      omitted ??= candidate
    else hints.push(candidate)
  }
  const overflow = omitted
  if (!overflow) return { buttonWidth, hints }

  // Reserve space for the disclosure, moving every displaced target into its list.
  const singles = hints
    .filter((hint) => !overlaps(hint, overflow))
    .slice(0, limit - 1)
  const shown = new Set(singles.map((hint) => hint.targets[0]))
  return {
    buttonWidth,
    hints: [
      ...singles,
      {
        ...overflow,
        collective: true as const,
        targets: targets.filter((target) => !shown.has(target))
      }
    ]
  }
}

let disclosureSequence = 0
const arrow = { left: '←', right: '→', top: '↑', bottom: '↓' }

function mountHintControls(
  root: HTMLElement,
  fallback: HTMLElement,
  activate: (target: Neighbor) => void
) {
  const document = root.ownerDocument
  // The renderer owns input isolation. This session owns the disclosure listeners.
  const listeners = new AbortController()
  const panelId = `offscreen-neighbors-${++disclosureSequence}`
  let layout: Hint[] = []
  let buttons: HTMLButtonElement[] = []
  let signature = ''
  let trigger: HTMLButtonElement | undefined
  let panel: HTMLDivElement | undefined

  const button = () => {
    const control = document.createElement('button')
    control.type = 'button'
    control.style.cssText =
      'box-sizing:border-box;min-height:44px;border:1px solid ButtonText;' +
      'border-radius:8px;background:ButtonFace;color:ButtonText;font:600 13px system-ui;cursor:pointer'
    return control
  }
  function close(restoreFocus = false) {
    if (!panel) return
    const previous = panel
    panel = undefined
    previous.remove()
    trigger?.setAttribute('aria-expanded', 'false')
    trigger?.removeAttribute('aria-controls')
    for (const control of buttons) control.hidden = false
    if (restoreFocus) trigger?.focus({ preventScroll: true })
  }
  function open(group: Hint) {
    if (!trigger) return
    const section = document.createElement('div')
    section.id = panelId
    section.setAttribute('role', 'group')
    section.setAttribute('aria-label', 'Offscreen neighbors')
    section.style.cssText =
      'position:absolute;left:50%;transform:translateX(-50%);width:min(240px,calc(100% - 16px));' +
      'max-height:calc(50% - 16px);overflow:auto;box-sizing:border-box;padding:8px;pointer-events:auto;' +
      'border:1px solid CanvasText;border-radius:10px;background:Canvas;color:CanvasText;z-index:1'
    const onTop = group.point.y >= root.clientHeight / 2
    section.style[onTop ? 'top' : 'bottom'] = `${margin}px`
    const list = document.createElement('ul')
    list.style.cssText =
      'list-style:none;padding:0;margin:0;display:grid;gap:6px'
    for (const target of group.targets) {
      const item = document.createElement('li')
      const control = button()
      control.style.width = '100%'
      control.textContent = target.label
      control.dataset.neighborKey = target.key
      item.append(control)
      list.append(item)
    }
    section.append(list)
    panel = section
    trigger.setAttribute('aria-expanded', 'true')
    trigger.setAttribute('aria-controls', panelId)
    for (const control of buttons) control.hidden = control !== trigger
    root.append(section)
    list.querySelector('button')?.focus({ preventScroll: true })
  }

  root.addEventListener(
    'click',
    (event) => {
      const control = (event.target as Element).closest('button')
      if (!control) return
      if (control === trigger) {
        if (panel) close(true)
        else {
          const group = layout.find((hint) => hint.collective)
          if (group) open(group)
        }
        return
      }
      const target = layout
        .flatMap((hint) => hint.targets)
        .find(({ key }) => key === control.dataset.neighborKey)
      if (target) {
        close()
        fallback.focus({ preventScroll: true })
        activate(target)
      }
    },
    { signal: listeners.signal }
  )
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && panel) {
        event.preventDefault()
        close(true)
      }
    },
    { signal: listeners.signal }
  )
  root.addEventListener(
    'focusout',
    (event) => {
      const next = event.relatedTarget as Node | null
      if (panel && next !== trigger && !panel.contains(next)) close()
    },
    { signal: listeners.signal }
  )

  return {
    update(
      next: ReturnType<typeof placeNeighborHints>,
      viewport: ViewportState
    ) {
      layout = next.hints
      root.style.width = `${viewport.width}px`
      root.style.height = `${viewport.height}px`
      const nextSignature = JSON.stringify(
        layout.map(({ collective, targets }) => [
          collective,
          targets.map(({ key, label }) => [key, label])
        ])
      )
      if (signature !== nextSignature) {
        signature = nextSignature
        const focused = document.activeElement as HTMLElement | null
        const hadFocus = root.contains(focused)
        const focusedKey = focused?.dataset.neighborKey
        close()
        trigger = undefined
        buttons = layout.map((hint) => {
          const control = button()
          control.style.cssText +=
            ';position:absolute;height:44px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 8px;pointer-events:auto'
          if (hint.collective) {
            trigger = control
            control.setAttribute('aria-expanded', 'false')
            control.setAttribute(
              'aria-label',
              `${hint.targets.length} more offscreen neighbors`
            )
          } else {
            const target = hint.targets[0]
            control.dataset.neighborKey = target.key
            control.setAttribute('aria-label', `Center on ${target.label}`)
          }
          return control
        })
        root.replaceChildren(...buttons)
        if (hadFocus) {
          const replacement =
            focusedKey === undefined
              ? trigger
              : (buttons.find(
                  (control) => control.dataset.neighborKey === focusedKey
                ) ?? trigger)
          ;(replacement ?? fallback).focus({ preventScroll: true })
        }
      }
      for (const [
        index,
        { point, side, targets, collective }
      ] of layout.entries()) {
        const control = buttons[index]
        const label = collective ? `${targets.length} more` : targets[0].label
        const text = `${arrow[side]} ${label}`
        if (control.textContent !== text) control.textContent = text
        control.style.width = `${next.buttonWidth}px`
        control.style.left = `${point.x - next.buttonWidth / 2}px`
        control.style.top = `${point.y - buttonHeight / 2}px`
      }
    },
    dispose() {
      if (root.contains(document.activeElement))
        fallback.focus({ preventScroll: true })
      listeners.abort()
      root.replaceChildren()
    }
  }
}

interface NeighborLayerOptions {
  anchorId: Id | null
  focusFallback: HTMLElement
  maxHints: number
  onActivate: (target: Neighbor) => void
  onUpdate?: (snapshot: RenderSnapshot, targets: Neighbor[]) => void
}

export function createOffscreenNeighborLayer(options: NeighborLayerOptions) {
  let anchorId = options.anchorId
  let invalidate: (() => void) | undefined
  let controls: ReturnType<typeof mountHintControls> | undefined
  const layer: HtmlGraphLayer = {
    id: 'offscreen-neighborhood',
    type: 'html',
    coordinates: 'screen',
    input: 'exclusive',
    mount(root, context) {
      // The entire graph stays interactive except where a control is painted.
      root.style.pointerEvents = 'none'
      invalidate = context.invalidate
      context.onCleanup(() => {
        controls?.dispose()
        controls = undefined
        invalidate = undefined
      })
    },
    update(root, { snapshot, viewport, worldToScreen }) {
      const targets = offscreenNeighbors(snapshot, anchorId)
      const anchor = snapshot.nodes.find((node) => node.id === anchorId)
      const placement =
        anchor &&
        placeNeighborHints(
          targets,
          worldToScreen(anchor.position),
          viewport,
          options.maxHints
        )
      if (placement?.hints.length) {
        controls ??= mountHintControls(
          root,
          options.focusFallback,
          options.onActivate
        )
        controls.update(placement, viewport)
      } else {
        controls?.dispose()
        controls = undefined
      }
      options.onUpdate?.(snapshot, targets)
    }
  }
  return {
    layer,
    setAnchor(id: Id | null) {
      anchorId = id
      invalidate?.()
    }
  }
}

const initialCamera = { center: { x: 0, y: 0 }, zoom: 1 }
const anchor = 'router'

export function mountOffscreenNeighborhood(
  host: HTMLElement,
  onCameraTarget: (label: string | null) => void,
  onScene: (scene: unknown) => void
) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport(initialCamera),
    theme: {
      backgroundColor: '#edf3f9',
      node: { shape: 'circle', fill: '#d4e4f8', stroke: '#224d76', radius: 18 },
      edge: { stroke: '#58718a', strokeWidth: 2 }
    },
    graph: {
      nodes: [
        { id: anchor, label: 'Router', position: { x: 0, y: 0 } },
        { id: 'desk', label: 'Help desk', position: { x: -76, y: 56 } },
        { id: 'relay', label: 'Relay', position: { x: 67, y: 166 } },
        { id: 'archive', label: 'Archive', position: { x: 820, y: 0 } },
        { id: 'gateway', label: 'Gateway', position: { x: 960, y: 0 } },
        { id: 'backup', label: 'Backup', position: { x: -820, y: 40 } },
        { id: 'retired', label: 'Retired', position: { x: -900, y: -450 } }
      ],
      edges: [
        { id: 'desk-link', source: anchor, target: 'desk' },
        { id: 'relay-link', source: anchor, target: 'relay' },
        { id: 'archive-primary', source: anchor, target: 'archive' },
        { id: 'archive-secondary', source: anchor, target: 'archive' },
        { id: 'gateway-link', source: anchor, target: 'gateway' },
        { id: 'backup-link', source: 'backup', target: anchor },
        { id: 'retired-link', source: anchor, target: 'retired' }
      ]
    }
  })
  engine.setViewFilters([
    {
      id: 'only-current',
      kind: 'node-filter',
      predicate: (node) => node.id !== 'retired'
    }
  ])
  engine.setInteractionState({ selectedNodeIds: [anchor] })

  let motion: ReturnType<typeof engine.animateViewport> | undefined
  const recipe = createOffscreenNeighborLayer({
    anchorId: anchor,
    focusFallback: host,
    maxHints: 3,
    onActivate(target) {
      const current = engine
        .viewSnapshot()
        .nodes.find((node) => node.key === target.key)
      if (!current?.position) return
      // A camera-only animation retains the current zoom and honors reduced motion.
      const move = engine.animateViewport(
        { center: current.position },
        { durationMs: 240 }
      )
      motion = move
      void move.finished.then(({ status }) => {
        if (motion !== move) return
        motion = undefined
        if (status === 'completed') onCameraTarget(target.label)
      })
    },
    onUpdate(snapshot, targets) {
      const { center, zoom, width, height } = snapshot.viewport
      onScene({
        camera: { center, zoom, width, height },
        selected: snapshot.interaction.selectedNodeIds,
        sourcePositions: engine
          .snapshot()
          .nodes.map(({ id, position }) => [id, position]),
        viewNodes: snapshot.nodes.map(({ id }) => id),
        neighbors: targets.map(({ id, edgeIds }) => ({ id, edgeIds }))
      })
    }
  })
  const layer = renderer.addLayer(recipe.layer)
  engine.mount(host)
  const detach = attachGraphInput(host, engine, renderer, {
    policy: { selection: false, drag: false }
  })
  return {
    setTracked(active: boolean) {
      recipe.setAnchor(active ? anchor : null)
    },
    reset() {
      motion = undefined
      engine.setViewport(initialCamera)
      onCameraTarget(null)
    },
    dispose() {
      motion = undefined
      detach()
      layer.dispose()
      engine.destroy()
    }
  }
}
