import {
  type GraphEdge,
  type GraphId,
  type GraphNode,
  type Point
} from '@graphspotlight/core'
import type { GraphEngine, GraphExtension } from '@graphspotlight/engine'
import { worldToScreen, type ScreenPoint } from '@graphspotlight/renderer'
import type { ConnectionEndpoint, EdgeEnd } from './connections.js'
import type {
  EdgeConnectionSession,
  EdgeEditingController
} from './controller.js'
import {
  handleMovesOf,
  nodesInViewOf,
  type HandleMove
} from './handle-moves.js'
import type { RectangleResizeHandle } from './legacy-rectangle-resize.js'
import type { ResizeCorner } from './rectangle-resize.js'
import type {
  DiagramToolHandle,
  DiagramToolsController,
  LegacyDiagramToolsController
} from './tools.js'

/**
 * A handle of the selected node or edge that people reach with the Tab key.
 *
 * @experimental
 */
export interface KeyHandle {
  readonly kind: 'resize' | 'bend' | 'bend-add' | 'segment' | 'edge-end'
  readonly itemType: 'node' | 'edge'
  readonly id: GraphId
  /** The label of the node, or both ends of the edge. */
  readonly name: string
  /** The side or corner of a rectangle. A circle has only one handle. */
  readonly side?: ResizeCorner | RectangleResizeHandle
  /** The place of a bend or of a part of an edge, from 1. */
  readonly position?: number
  readonly count?: number
  readonly end?: EdgeEnd
}

/** @experimental */
export interface KeyHandleEvent {
  /**
   * `unchanged` is a key press that a limit stops, or an end without a change.
   * `rejected` is a new edge end that the graph or your app did not accept.
   */
  readonly type:
    | 'started'
    | 'moved'
    | 'unchanged'
    | 'confirmed'
    | 'cancelled'
    | 'removed'
    | 'rejected'
  readonly handle: KeyHandle
  /** The size of a node in graph units. */
  readonly size?: { readonly width: number; readonly height: number }
  /** The distance of a bend from its start. Positive `y` is down. */
  readonly offset?: Point
  /** The node that the edge end goes to. */
  readonly target?: { readonly name: string; readonly portId?: string }
  /** Why a new edge end was rejected. */
  readonly message?: string
}

/** @experimental */
export interface HandleKeysOptions<N = unknown, E = unknown> {
  /** The element that also holds the tools. */
  readonly container: HTMLElement
  /** Handles to resize nodes and bend edges. */
  readonly tools?:
    DiagramToolsController<N, E> | LegacyDiagramToolsController<N, E>
  /** Handles at both ends of an edge. */
  readonly edges?: EdgeEditingController<N, E>
  readonly id?: string
  /** Distance of one step in CSS pixels. Default 10. A grid comes first. */
  readonly step?: number
  /** How many steps Shift makes at once. Default 5. */
  readonly largeStep?: number
  /** Texts for screen readers, for example to translate them. */
  readonly labels?: {
    /** Name of all handles together. Default "Handles". */
    readonly group?: string
    /** Explains the keys. An empty string removes it. */
    readonly instructions?: string
    readonly handle?: (handle: KeyHandle) => string
    /** Announces what happened. An empty string says nothing. */
    readonly event?: (event: KeyHandleEvent) => string
  }
}

interface Entry {
  readonly key: string
  readonly handle: KeyHandle
  readonly point: ScreenPoint
  readonly tool?: DiagramToolHandle
}

/** What the arrow keys change until Enter or Escape. */
interface Change {
  key: string
  handle: KeyHandle
  readonly move?: HandleMove
  readonly session?: EdgeConnectionSession
  /** Free ends by distance. The first one is where the edge ends now. */
  readonly targets?: readonly Target[]
  target: number
  offset: Point
  isConfirming: boolean
}

interface Target {
  readonly endpoint: ConnectionEndpoint
  readonly node: GraphNode
  readonly point: ScreenPoint
}

const SIZE = 24
const MARGIN = 24
const DEFAULT_STEP = 10
const DEFAULT_LARGE_STEP = 5
const HIDDEN =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;'
const INSTRUCTIONS =
  'Arrow keys move a handle, with Shift in larger steps. Enter confirms, Escape cancels. Delete removes a bend, or your changes of a right-angled line.'
const SVG = 'http://www.w3.org/2000/svg'

const SIDES: Record<ResizeCorner | RectangleResizeHandle, string> = {
  nw: 'top left',
  ne: 'top right',
  se: 'bottom right',
  sw: 'bottom left',
  'north-west': 'top left',
  north: 'top',
  'north-east': 'top right',
  east: 'right',
  'south-east': 'bottom right',
  south: 'bottom',
  'south-west': 'bottom left',
  west: 'left'
}

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowRight: { x: 1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowDown: { x: 0, y: 1 },
  ArrowUp: { x: 0, y: -1 }
}

const nameOf = (item: { id: GraphId; label?: string } | undefined) =>
  item?.label || String(item?.id ?? '')

function describeHandle(handle: KeyHandle): string {
  const { name, position, count } = handle
  switch (handle.kind) {
    case 'resize':
      return handle.side
        ? `Size of ${name}, ${SIDES[handle.side]}`
        : `Size of ${name}`
    case 'bend':
      return `Bend ${String(position)} of ${String(count)}, ${name}`
    case 'bend-add':
      return count === 1
        ? `New bend, ${name}`
        : `New bend in part ${String(position)} of ${String(count)}, ${name}`
    case 'segment':
      return `Part ${String(position)} of ${String(count)}, ${name}`
    case 'edge-end':
      return `${handle.end === 'source' ? 'Start' : 'End'} of ${name}`
  }
}

function describeEvent(event: KeyHandleEvent): string {
  const { size, offset, target } = event
  const place = size
    ? `${String(Math.round(size.width))} by ${String(Math.round(size.height))}`
    : target
      ? target.portId === undefined
        ? target.name
        : `${target.name}, port ${target.portId}`
      : offset
        ? [
            offset.x &&
              `${String(Math.abs(Math.round(offset.x)))} ${offset.x > 0 ? 'right' : 'left'}`,
            offset.y &&
              `${String(Math.abs(Math.round(offset.y)))} ${offset.y > 0 ? 'down' : 'up'}`
          ]
            .filter(Boolean)
            .join(', ') || 'At the start'
        : ''
  switch (event.type) {
    case 'started':
      return event.handle.kind === 'edge-end'
        ? 'Choose a node with the arrow keys'
        : 'Move with the arrow keys'
    case 'moved':
      return place
    case 'unchanged':
      return 'No change'
    case 'confirmed':
      return place ? `Done, ${place}` : 'Done'
    case 'cancelled':
      return 'Cancelled'
    case 'removed':
      return event.handle.kind === 'segment' ? 'Automatic line' : 'Bend removed'
    case 'rejected':
      return event.message ?? 'Not possible'
  }
}

/**
 * Makes the handles of the selected node or edge work without a pointer. Tab
 * reaches each one, the arrow keys move it, Enter confirms and Escape cancels.
 * Each change is one step in the history of the tools. With more than one
 * selected item there are no handles to reach.
 *
 * @experimental
 */
export function createHandleKeys<N = unknown, E = unknown>(
  options: HandleKeysOptions<N, E>
): GraphExtension<N, E> {
  const { container, tools, edges, labels = {} } = options
  if (typeof container?.addEventListener !== 'function')
    throw new TypeError('Handle keys need a container element.')
  const step = options.step ?? DEFAULT_STEP
  const largeStep = options.largeStep ?? DEFAULT_LARGE_STEP
  if (!(step > 0 && largeStep > 0))
    throw new TypeError('step and largeStep must be positive numbers.')
  const moves = tools && handleMovesOf(tools)

  return {
    id: options.id ?? 'graphspotlight-handle-keys',
    category: 'behavior',
    activate(scope) {
      const stop = mount(scope.engine)
      scope.onCleanup(stop)
    }
  }

  function mount(engine: GraphEngine<N, E>): () => void {
    const document = container.ownerDocument
    const root = document.createElement('div')
    root.dataset.graphspotlightHandles = ''
    root.style.cssText =
      'position:absolute;inset:0;overflow:hidden;pointer-events:none;'
    // Browse mode of a screen reader would keep the arrow keys for itself.
    const group = document.createElement('div')
    group.setAttribute('role', 'application')
    group.setAttribute('aria-label', labels.group ?? 'Handles')
    group.hidden = true
    const status = document.createElement('div')
    status.setAttribute('role', 'status')
    status.style.cssText = HIDDEN
    const help = document.createElement('div')
    help.id = `graphspotlight-handle-help-${String((nextId += 1))}`
    help.hidden = true
    help.textContent = labels.instructions ?? INSTRUCTIONS
    const preview = document.createElementNS(SVG, 'svg')
    preview.setAttribute('aria-hidden', 'true')
    preview.style.cssText = 'position:absolute;width:100%;height:100%;'
    const line = document.createElementNS(SVG, 'line')
    line.setAttribute('stroke', '#1d4ed8')
    line.setAttribute('stroke-width', '2')
    line.setAttribute('stroke-dasharray', '6 4')
    root.append(preview, group, status, help)

    const isStatic =
      document.defaultView?.getComputedStyle(container).position === 'static'
    const previousPosition = container.style.position
    if (isStatic) container.style.position = 'relative'
    container.append(root)

    const buttons = new Map<string, HTMLElement>()
    let entries: readonly Entry[] = []
    let change: Change | null = null
    let isUpdating = false
    /** Where a moved segment is. Its number can be another one now. */
    let settled: ScreenPoint | null = null

    const closestSegment = (point: ScreenPoint) =>
      entries
        .filter(({ handle }) => handle.kind === 'segment')
        .sort((a, b) => distance(a.point, point) - distance(b.point, point))[0]
        ?.key

    const announce = (
      type: KeyHandleEvent['type'],
      handle: KeyHandle,
      detail: Omit<KeyHandleEvent, 'type' | 'handle'> = {}
    ) => {
      const event = { type, handle, ...detail }
      status.textContent = (labels.event ?? describeEvent)(event)
    }

    /** What the texts say about the place of the handle. */
    const detail = (
      current: Change
    ): Omit<KeyHandleEvent, 'type' | 'handle'> => {
      const { handle, targets, offset } = current
      if (targets) {
        const { node, endpoint } = targets[current.target]
        const { portId } = endpoint
        return {
          target: {
            name: nameOf(node),
            ...(portId === undefined ? {} : { portId })
          }
        }
      }
      if (handle.kind !== 'resize') return { offset }
      const size = current.move?.size()
      return size ? { size } : {}
    }

    const collect = (): Entry[] => {
      const { selectedNodeIds, selectedEdgeIds } = engine.getInteractionState()
      if (selectedNodeIds.length + selectedEdgeIds.length !== 1) return []
      const [edgeId] = selectedEdgeIds
      if (edgeId === undefined) {
        const node = engine.store.getNode(selectedNodeIds[0])
        return (tools?.getHandles() ?? [])
          .filter((tool) => tool.itemType === 'node' && tool.id === node?.id)
          .map((tool) => {
            const side = tool.corner ?? tool.resizeHandle
            return {
              key: `resize ${side ?? ''}`,
              point: tool.point,
              tool,
              handle: {
                kind: 'resize',
                itemType: 'node',
                id: tool.id,
                name: nameOf(node),
                ...(side ? { side } : {})
              }
            }
          })
      }
      const edge = engine.store.getEdge(edgeId)
      if (!edge) return []
      const base = {
        itemType: 'edge',
        id: edge.id,
        name: edgeName(edge)
      } as const
      const ends = (edges?.getEndpointHandles() ?? [])
        .filter((handle) => handle.edgeId === edge.id)
        .map(({ end, point }): Entry => ({
          key: end,
          point,
          handle: { ...base, kind: 'edge-end', end }
        }))
      const parts = (tools?.getHandles() ?? []).filter(
        (tool) => tool.itemType === 'edge' && tool.id === edge.id
      )
      const bends = parts.filter(({ kind }) => kind === 'bend').length
      // In the order in which they lie on the edge.
      const along = parts
        .sort(
          (a, b) =>
            a.index! - b.index! ||
            Number(a.kind === 'bend') - Number(b.kind === 'bend')
        )
        .map((tool, place): Entry => {
          const kind = tool.kind as 'bend' | 'bend-add' | 'segment'
          return {
            key: `${kind} ${String(tool.index)}`,
            point: tool.point,
            tool,
            handle: {
              ...base,
              kind,
              // A part that a node covers has no handle.
              position: (kind === 'segment' ? place : tool.index!) + 1,
              count:
                kind === 'segment'
                  ? parts.length
                  : kind === 'bend'
                    ? bends
                    : bends + 1
            }
          }
        })
      return [
        ...ends.filter(({ key }) => key === 'source'),
        ...along,
        ...ends.filter(({ key }) => key === 'target')
      ]
    }

    const edgeName = (edge: GraphEdge<E>) =>
      edge.label ||
      `${nameOf(engine.store.getNode(edge.source))} to ${nameOf(engine.store.getNode(edge.target))}`

    const pointOf = (entry: Entry): ScreenPoint =>
      change?.key === entry.key && change.targets
        ? pointOfTarget(change.targets[change.target])
        : entry.point

    /** The view may have moved since the targets were collected. */
    const pointOfTarget = ({ endpoint, point }: Target): ScreenPoint =>
      portsOf(endpoint.nodeId).find(({ portId }) => portId === endpoint.portId)
        ?.point ??
      screenPointOf(endpoint.nodeId) ??
      point

    const portsOf = (nodeId: GraphId) =>
      (edges?.getPortHandles() ?? []).filter((port) => port.nodeId === nodeId)

    const screenPointOf = (nodeId: GraphId): ScreenPoint | null => {
      const position = engine.store.getNode(nodeId)?.position
      return position ? worldToScreen(engine.getViewport(), position) : null
    }

    const update = () => {
      if (isUpdating) return
      if (change?.move && !change.move.isOpen()) {
        announce('cancelled', change.handle)
        change = null
      }
      isUpdating = true
      try {
        entries = collect()
        const focused = document.activeElement
        const moved = settled
        settled = null
        const keys = new Set(entries.map(({ key }) => key))
        const lost = [...buttons].find(
          ([key, button]) => button === focused && !keys.has(key)
        )?.[0]
        // First of all, so that the others keep their place and the focus.
        for (const [key, button] of buttons)
          if (!keys.has(key)) {
            button.remove()
            buttons.delete(key)
          }
        entries.forEach((entry, index) => {
          let button = buttons.get(entry.key)
          if (!button)
            buttons.set(entry.key, (button = createButton(entry.key)))
          const label = (labels.handle ?? describeHandle)(entry.handle)
          if (button.getAttribute('aria-label') !== label)
            button.setAttribute('aria-label', label)
          const { x, y } = pointOf(entry)
          button.style.transform = `translate(${String(x - SIZE / 2)}px,${String(y - SIZE / 2)}px)`
          // Moving a button that has its place already would drop the focus.
          if (group.children[index] !== button)
            group.insertBefore(button, group.children[index] ?? null)
        })
        group.hidden = entries.length === 0
        // A removed bend leaves the straight part that it was on.
        const besideLost = lost?.replace('bend ', 'bend-add ')
        const wanted =
          change?.key ??
          (moved && closestSegment(moved)) ??
          (lost &&
            (entries.find(({ key }) => key === besideLost) ?? entries[0])?.key)
        if (wanted && buttons.get(wanted) !== document.activeElement)
          buttons.get(wanted)?.focus({ preventScroll: true })
        // Without a handle, the focus would go back to the top of the page.
        if (lost && entries.length === 0) container.focus()
        drawPreview()
      } finally {
        isUpdating = false
      }
    }

    const drawPreview = () => {
      const { end } = change?.handle ?? {}
      const other = entries.find(
        ({ handle }) => handle.kind === 'edge-end' && handle.end !== end
      )
      if (!change?.targets || change.target === 0 || !other) {
        line.remove()
        return
      }
      const to = pointOfTarget(change.targets[change.target])
      line.setAttribute('x1', String(other.point.x))
      line.setAttribute('y1', String(other.point.y))
      line.setAttribute('x2', String(to.x))
      line.setAttribute('y2', String(to.y))
      preview.append(line)
    }

    const createButton = (key: string) => {
      // Styles of the page for its buttons would change the size of a <button>.
      const button = document.createElement('div')
      button.setAttribute('role', 'button')
      button.tabIndex = 0
      button.style.cssText = `position:absolute;left:0;top:0;width:${String(SIZE)}px;height:${String(SIZE)}px;border-radius:6px;outline:none;`
      if (help.textContent) button.setAttribute('aria-describedby', help.id)
      button.addEventListener('focus', () => {
        button.style.boxShadow =
          '0 0 0 2px #ffffff,0 0 0 4px #1d4ed8,0 0 0 6px #ffffff'
        if (!isUpdating) reveal(key)
      })
      button.addEventListener('blur', () => {
        button.style.boxShadow = ''
        // Going on to another control keeps the change, like in a text field.
        if (!isUpdating && change?.key === key && !change.isConfirming)
          void finish(true)
      })
      button.addEventListener('keydown', (event) => onKeyDown(event, key))
      return button
    }

    /** Moves the view when the handle lies outside of it. */
    const reveal = (key: string) => {
      const entry = entries.find((item) => item.key === key)
      if (!entry) return
      const viewport = engine.getViewport()
      const { x, y } = pointOf(entry)
      const outside = (value: number, size: number) =>
        Math.min(0, value - MARGIN) + Math.max(0, value - size + MARGIN)
      const moved = {
        x: outside(x, viewport.width) / viewport.zoom,
        y: outside(y, viewport.height) / viewport.zoom
      }
      if (moved.x === 0 && moved.y === 0) return
      engine.setViewport({
        ...viewport,
        center: {
          x: viewport.center.x + moved.x,
          y: viewport.center.y + moved.y
        }
      })
    }

    const start = (key: string): Change | null => {
      const entry = entries.find((item) => item.key === key)
      if (!entry) return null
      const { handle, tool } = entry
      const base = {
        key,
        handle,
        target: 0,
        offset: { x: 0, y: 0 },
        isConfirming: false
      }
      if (tool) {
        const move = moves?.start(tool)
        return move ? { ...base, move } : null
      }
      const started = edges!.startConnection({
        kind: 'reconnect',
        edgeId: handle.id,
        end: handle.end!
      })
      if (!started.ok) {
        announce('rejected', handle, { message: started.message })
        return null
      }
      return {
        ...base,
        session: started.session as EdgeConnectionSession,
        targets: collectTargets(entry)
      }
    }

    const collectTargets = ({ handle, point }: Entry): Target[] => {
      const edge = engine.store.getEdge(handle.id)!
      const nodeId = edge[handle.end!]
      const closest = portsOf(nodeId).sort(
        (a, b) => distance(a.point, point) - distance(b.point, point)
      )[0]
      const current: Target = {
        endpoint: {
          nodeId,
          ...(closest ? { portId: closest.portId } : {})
        },
        node: engine.store.getNode(nodeId)!,
        point
      }
      const ports = new Map<GraphId, Target[]>()
      for (const port of edges!.getPortHandles()) {
        const node = engine.store.getNode(port.nodeId)
        if (!node) continue
        const list = ports.get(node.id) ?? []
        list.push({
          endpoint: { nodeId: node.id, portId: port.portId },
          node,
          point: port.point
        })
        ports.set(node.id, list)
      }
      const others = nodesInViewOf(edges!).flatMap((id): Target[] => {
        const source = engine.store.getNode(id)
        const at = source && screenPointOf(source.id)
        if (!source || !at) return []
        return (
          ports.get(source.id) ?? [
            { endpoint: { nodeId: source.id }, node: source, point: at }
          ]
        )
      })
      return [
        current,
        ...others
          .filter(
            ({ endpoint }) =>
              endpoint.nodeId !== nodeId ||
              endpoint.portId !== current.endpoint.portId
          )
          .map((target) => ({ target, far: distance(target.point, point) }))
          .sort((a, b) => a.far - b.far)
          .map(({ target }) => target)
      ]
    }

    /** Goes on to the next end that the rules allow. */
    const chooseTarget = (
      current: Change,
      direction: number,
      count: number,
      isWanted: (target: Target) => boolean = () => true
    ): boolean => {
      const targets = current.targets!
      let found = current.target
      for (
        let index = current.target + direction;
        index >= 0 && index < targets.length && count > 0;
        index += direction
      ) {
        if (!isWanted(targets[index])) continue
        if (
          index > 0 &&
          !current.session!.chooseTarget(targets[index].endpoint).ok
        )
          continue
        found = index
        count -= 1
      }
      // The last try may have been one that is not allowed.
      if (found > 0) current.session!.chooseTarget(targets[found].endpoint)
      if (found === current.target) return false
      current.target = found
      return true
    }

    const finish = async (commit: boolean): Promise<void> => {
      const current = change
      if (!current || current.isConfirming) return
      const { handle, move, session } = current
      if (move) {
        const result = detail(current)
        const entry = entries.find(({ key }) => key === current.key)
        const hasFocus = root.contains(document.activeElement)
        change = null
        if (handle.kind === 'segment' && hasFocus && entry)
          settled = entry.point
        const isChanged = move.end(commit)
        announce(
          commit ? (isChanged ? 'confirmed' : 'unchanged') : 'cancelled',
          handle,
          commit && isChanged ? result : {}
        )
        return
      }
      if (!commit || current.target === 0) {
        change = null
        session!.cancel(commit ? 'api' : 'escape')
        announce(commit ? 'unchanged' : 'cancelled', handle)
        update()
        return
      }
      const result = detail(current)
      current.isConfirming = true
      try {
        const confirmed = await session!.confirm()
        if (confirmed.ok) announce('confirmed', handle, result)
        else
          announce('rejected', handle, {
            ...result,
            message: 'message' in confirmed ? confirmed.message : undefined
          })
      } finally {
        session!.cancel()
        if (change === current) change = null
        if (isMounted) update()
      }
    }

    const onKeyDown = (event: KeyboardEvent, key: string) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing)
        // An undo in the middle of a change would meet an open step.
        return change ? event.stopPropagation() : undefined
      const arrow = Object.hasOwn(ARROWS, event.key) ? ARROWS[event.key] : null
      const isConfirm = event.key === 'Enter' || event.key === ' '
      const isRemove = event.key === 'Delete' || event.key === 'Backspace'
      const isLetter =
        !isConfirm &&
        [...event.key].length === 1 &&
        (key === 'source' || key === 'target')
      if (!arrow && !isConfirm && !isRemove && !isLetter) {
        if (event.key !== 'Escape' || !change) return
      }
      event.preventDefault()
      event.stopPropagation()
      if (change?.isConfirming) return
      if (event.key === 'Escape') return void finish(false)
      if (isRemove) return removeBend(key)
      if (isConfirm && change) return void finish(true)
      if (!change) {
        change = start(key)
        if (!change) return
        if (isConfirm) return announce('started', change.handle)
      }
      const current = change
      const count = event.shiftKey ? largeStep : 1
      const isMoved = current.move
        ? moveBy(current, arrow!, count)
        : isLetter
          ? chooseByLetter(current, event.key)
          : chooseTarget(current, arrow!.x + arrow!.y, count)
      announce(isMoved ? 'moved' : 'unchanged', current.handle, detail(current))
      if (!isMoved) return
      update()
      reveal(current.key)
    }

    const moveBy = (current: Change, arrow: Point, count: number) => {
      const unit =
        moves!.grid() ||
        Math.max(1, Math.round(step / engine.getViewport().zoom))
      const delta = { x: arrow.x * unit * count, y: arrow.y * unit * count }
      if (!current.move!.move(delta)) return false
      current.offset = {
        x: current.offset.x + delta.x,
        y: current.offset.y + delta.y
      }
      if (current.handle.kind === 'bend-add') {
        // From the first step on, the new bend is one like the others.
        const { position = 1, count: parts = 1 } = current.handle
        current.key = `bend ${String(position - 1)}`
        current.handle = { ...current.handle, kind: 'bend', count: parts }
        engine.render()
      }
      return true
    }

    const chooseByLetter = (current: Change, letter: string) => {
      const isWanted = ({ node }: Target) =>
        nameOf(node).toLowerCase().startsWith(letter.toLowerCase())
      if (chooseTarget(current, 1, 1, isWanted)) return true
      // Once around, like in a select box.
      const before = current.target
      current.target = 0
      if (chooseTarget(current, 1, 1, isWanted) && current.target !== before)
        return true
      current.target = before
      if (before > 0)
        current.session!.chooseTarget(current.targets![before].endpoint)
      return false
    }

    const removeBend = (key: string) => {
      const entry = entries.find((item) => item.key === key)
      const kind = entry?.handle.kind
      if (change || !entry || (kind !== 'bend' && kind !== 'segment')) return
      if (moves!.removeBend(entry.handle.id, entry.tool!.index!))
        announce('removed', entry.handle)
    }

    let isMounted = true
    const stopRender = engine.onLifecycle('render:after', update)
    update()
    return () => {
      isMounted = false
      stopRender()
      const current = change
      change = null
      current?.move?.end(false)
      current?.session?.cancel()
      const hadFocus = root.contains(document.activeElement)
      root.remove()
      if (hadFocus) container.focus()
      if (isStatic) container.style.position = previousPosition
    }
  }
}

let nextId = 0

const distance = (a: ScreenPoint, b: ScreenPoint) =>
  Math.hypot(a.x - b.x, a.y - b.y)
