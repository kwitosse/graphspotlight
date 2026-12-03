import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  GRAPHORA_STYLE_ATTRIBUTE,
  worldToScreen,
  type GraphRegionNode,
  type HtmlGraphLayer,
  type RenderNode,
  type RenderSnapshot,
  type ScreenPoint,
  type ViewportState
} from '@graphspotlight/renderer'

type Id = RenderNode['id']
type Direction = 'left' | 'right' | 'top' | 'bottom'
type ScreenBounds = NonNullable<GraphRegionNode['bounds']>
type CustomNodeBounds = ReadonlyMap<RenderNode['key'], ScreenBounds>

interface Neighbor {
  key: RenderNode['key']
  id: Id
  label: string
  edgeIds: Id[]
  point: ScreenPoint
}

const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, high))

function intersectsViewport(
  bounds: ScreenBounds,
  { width, height }: ViewportState
) {
  return (
    bounds.maxX >= 0 &&
    bounds.minX <= width &&
    bounds.maxY >= 0 &&
    bounds.minY <= height
  )
}

function builtInBodyIntersects(
  node: RenderNode,
  point: ScreenPoint,
  viewport: ViewportState
) {
  const { width, height, zoom } = viewport
  // All built-in bodies are symmetric and monotone along both axes. The
  // closest point of the viewport to the center decides the intersection.
  const dx = Math.max(0, -point.x, point.x - width)
  const dy = Math.max(0, -point.y, point.y - height)
  const halfStroke = node.style.strokeWidth / 2
  const radius = node.radius * zoom
  const halfWidth = (node.size.width * zoom) / 2
  const halfHeight = (node.size.height * zoom) / 2
  if (node.boundary === 'rectangle')
    return dx <= halfWidth + halfStroke && dy <= halfHeight + halfStroke

  switch (node.style.shape) {
    case 'square':
      return Math.max(dx, dy) <= radius + halfStroke
    case 'diamond':
      // Canvas uses a miter join. Offset each 45-degree edge by half the stroke.
      return dx + dy <= radius + Math.SQRT2 * halfStroke
    case 'rounded-rect': {
      // Match the Canvas corner radius. The outer stroke grows the rounded
      // contour around the same corner centers.
      const corner = Math.min(halfWidth, halfHeight) / 4
      return (
        Math.hypot(
          Math.max(0, dx - halfWidth + corner),
          Math.max(0, dy - halfHeight + corner)
        ) <=
        corner + halfStroke
      )
    }
    default:
      return Math.hypot(dx, dy) <= radius + halfStroke
  }
}

export function offscreenNeighbors(
  snapshot: RenderSnapshot,
  anchorId: Id | null,
  customBounds?: CustomNodeBounds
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
    const bounds = customBounds?.get(targetKey)
    const point = bounds
      ? {
          x: (bounds.minX + bounds.maxX) / 2,
          y: (bounds.minY + bounds.maxY) / 2
        }
      : worldToScreen(viewport, target.position)
    if (
      bounds
        ? intersectsViewport(bounds, viewport)
        : builtInBodyIntersects(target, point, viewport)
    )
      continue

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

  // Find the viewport exit first, then inset the button to leave room for focus.
  const left = margin + buttonWidth / 2
  const top = margin + buttonHeight / 2
  const anchorInFrame =
    anchor.x >= 0 && anchor.x <= width && anchor.y >= 0 && anchor.y <= height
  const origin = anchorInFrame ? anchor : { x: width / 2, y: height / 2 }
  const candidates = targets.map<Hint>((target) => {
    const dx = target.point.x - origin.x
    const dy = target.point.y - origin.y
    const tx = dx === 0 ? Infinity : ((dx < 0 ? 0 : width) - origin.x) / dx
    const ty = dy === 0 ? Infinity : ((dy < 0 ? 0 : height) - origin.y) / dy
    const t = Math.min(tx, ty)
    return {
      point: {
        x: clamp(origin.x + dx * t, left, width - left),
        y: clamp(origin.y + dy * t, top, height - top)
      },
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
  function positionDisclosure(
    section: HTMLElement,
    group: Hint,
    height: number
  ) {
    const buttonTop = group.point.y - buttonHeight / 2
    const buttonBottom = group.point.y + buttonHeight / 2
    const above = buttonTop - gap - margin
    const below = height - buttonBottom - gap - margin
    const placeAbove = above >= below
    section.style.top = placeAbove ? '' : `${buttonBottom + gap}px`
    section.style.bottom = placeAbove ? `${height - buttonTop + gap}px` : ''
    section.style.maxHeight = `${Math.max(0, placeAbove ? above : below)}px`
  }
  function open(group: Hint) {
    if (!trigger) return
    const section = document.createElement('div')
    section.id = panelId
    section.setAttribute('role', 'group')
    section.setAttribute('aria-label', 'Offscreen neighbors')
    section.style.cssText =
      'position:absolute;left:50%;transform:translateX(-50%);width:min(240px,calc(100% - 16px));' +
      'overflow:auto;overscroll-behavior:contain;scroll-padding:8px;box-sizing:border-box;padding:8px;pointer-events:auto;' +
      'border:1px solid CanvasText;border-radius:10px;background:Canvas;color:CanvasText;z-index:1'
    positionDisclosure(section, group, root.clientHeight)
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
      const group = panel && layout.find((hint) => hint.collective)
      if (panel && group) positionDisclosure(panel, group, viewport.height)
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
  /**
   * For custom visuals, supply CSS-pixel bounds enclosing each full painted body.
   * A hint is shown only when the entire supplied rectangle is outside the viewport.
   * Use renderer.getCustomNodeBounds(snapshot) for declared Canvas visual bounds,
   * or supply application bounds when drawing extends beyond those rectangles.
   */
  getCustomNodeBounds?: (snapshot: RenderSnapshot) => CustomNodeBounds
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
      const targets = offscreenNeighbors(
        snapshot,
        anchorId,
        options.getCustomNodeBounds?.(snapshot)
      )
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

function cornerNeighborhood(width: number, height: number) {
  const cornerNodes = [
    ['diamond-outside', 'Offscreen diamond', -1, -1, 16, 'diamond', 20, 0],
    ['diamond-visible', 'Visible diamond', 1, -1, 4, 'diamond', 20, 0],
    [
      'rounded-outside',
      'Offscreen rounded node',
      -1,
      1,
      23,
      'rounded-rect',
      24,
      0
    ],
    [
      'rounded-stroke',
      'Visible rounded stroke',
      1,
      1,
      23,
      'rounded-rect',
      24,
      8
    ]
  ] as const
  return {
    nodes: [
      { id: anchor, label: 'Router', position: { x: 0, y: 0 } },
      ...cornerNodes.map(
        ([
          id,
          label,
          horizontal,
          vertical,
          offset,
          shape,
          radius,
          strokeWidth
        ]) => ({
          id,
          label,
          position: {
            x: horizontal * (width / 2 + offset),
            y: vertical * (height / 2 + offset)
          },
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              shape,
              radius,
              strokeWidth,
              fill: '#a51535',
              stroke: '#a51535'
            }
          }
        })
      )
    ],
    edges: cornerNodes.map(([id]) => ({
      id: `${id}-link`,
      source: anchor,
      target: id
    }))
  }
}

export function mountOffscreenNeighborhood(
  host: HTMLElement,
  onCameraTarget: (label: string | null) => void,
  onScene: (scene: unknown) => void,
  scenario: boolean | 'corners' = false
) {
  const renderer = new CanvasGraphRenderer()
  const corners = scenario === 'corners'
  const services = Array.from({ length: 20 }, (_, index) => ({
    id: `service-${index + 1}`,
    label: `Service ${index + 1}`,
    position: { x: 820 + index * 32, y: 0 }
  }))
  const engine = createGraphEngine({
    renderer,
    viewport: createViewport(initialCamera),
    theme: {
      backgroundColor: '#edf3f9',
      node: { shape: 'circle', fill: '#d4e4f8', stroke: '#224d76', radius: 18 },
      edge: { stroke: corners ? 'transparent' : '#58718a', strokeWidth: 2 },
      label: { visible: !corners }
    },
    graph: corners
      ? cornerNeighborhood(host.clientWidth, host.clientHeight)
      : scenario
        ? {
            nodes: [
              { id: anchor, label: 'Router', position: { x: 0, y: 0 } },
              ...services
            ],
            edges: services.map(({ id }) => ({
              id: `${id}-link`,
              source: anchor,
              target: id
            }))
          }
        : {
            nodes: [
              { id: anchor, label: 'Router', position: { x: 0, y: 0 } },
              { id: 'desk', label: 'Help desk', position: { x: -76, y: 56 } },
              { id: 'relay', label: 'Relay', position: { x: 67, y: 166 } },
              { id: 'archive', label: 'Archive', position: { x: 820, y: 0 } },
              { id: 'gateway', label: 'Gateway', position: { x: 960, y: 0 } },
              { id: 'backup', label: 'Backup', position: { x: -820, y: 40 } },
              {
                id: 'retired',
                label: 'Retired',
                position: { x: -900, y: -450 }
              }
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
    getCustomNodeBounds: (snapshot) => renderer.getCustomNodeBounds(snapshot),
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
