import type { GraphId } from '@graphspotlight/core'
import type {
  RenderNode,
  RenderSize,
  RenderSnapshot,
  RenderViewIdentity
} from './contract.js'
import type { HtmlGraphLayer, GraphLayerContext } from './layers.js'
import { worldToScreen } from './viewport.js'

/** Structural bridge to public engine measurements; no renderer→engine dependency. */
export interface HtmlNodeMeasurementHost {
  getNodeMeasurements(): readonly {
    readonly id: GraphId
    readonly width: number
    readonly height: number
  }[]
  updateNodeMeasurements(
    updates: readonly {
      readonly id: GraphId
      readonly width: number
      readonly height: number
    }[],
    options?: {
      readonly owner?: object
      readonly claim?: boolean
      readonly expectedSourceVersion?: number
      readonly expectedView?: RenderViewIdentity | null
    }
  ): boolean
  clearNodeMeasurements(
    ids?: readonly GraphId[],
    options?: { readonly owner?: object }
  ): unknown
}
export interface HtmlNodeCardContext<N = unknown, E = unknown> {
  readonly node: RenderNode<N>
  readonly snapshot: RenderSnapshot<N, E>
  /** Aborted when card content changes or the card is removed. */
  readonly signal: AbortSignal
  /** Guard asynchronous content/asset completions before writing DOM. */
  isCurrent(): boolean
  /** Lifetime cleanup, separate from the content-epoch abort signal. */
  onCleanup(cleanup: () => void): void
  invalidate(): void
}
export interface HtmlNodeCard<N = unknown, E = unknown> {
  update?(context: HtmlNodeCardContext<N, E>): void
  /** False only when the last update made no synchronous DOM changes. Observer and owner checks remain active. */
  shouldMeasureAfterUpdate?(): boolean
  dispose?(): void
}
export interface HtmlNodeResizeObserver {
  observe(element: HTMLElement): void
  disconnect(): void
}
export interface HtmlNodeLayerOptions<N = unknown, E = unknown> {
  readonly id?: string
  readonly label?: string
  readonly measurements: HtmlNodeMeasurementHost
  /** Mount inside the owned rectangular shell; do not retain the parent shell. */
  readonly mountCard: (
    content: HTMLElement,
    context: HtmlNodeCardContext<N, E>
  ) => HtmlNodeCard<N, E> | void
  readonly shouldRender?: (node: RenderNode<N>) => boolean
  readonly minZoom?: number
  readonly overscan?: number
  readonly maxMounted?: number
  readonly estimatedSize?: RenderSize
  readonly maxCardSize?: RenderSize
  readonly resizeObserver?: (
    callback: () => void
  ) => HtmlNodeResizeObserver | null
}
interface CardEntry<N, E> {
  readonly shell: HTMLElement
  readonly content: HTMLElement
  node: RenderNode<N>
  context: HtmlNodeCardContext<N, E>
  snapshot: RenderSnapshot<N, E>
  card?: HtmlNodeCard<N, E>
  readonly cleanups: Array<() => void>
  controller: AbortController
  observer: HtmlNodeResizeObserver | null
  contentObserver: MutationObserver | null
  observationEpoch: number
  contentEpoch: number
  claimed: boolean
  lost: boolean
  closed: boolean
  shown: boolean
  width: number
  height: number
}

/** Virtualized measured HTML cards over the canonical Canvas rectangle fallback. */
export function createHtmlNodeLayer<N = unknown, E = unknown>(
  options: HtmlNodeLayerOptions<N, E>
): HtmlGraphLayer<N, E> {
  const minZoom = nonnegative(options.minZoom ?? 0.5, 'minZoom')
  const overscan = nonnegative(options.overscan ?? 96, 'overscan')
  const maxMounted = options.maxMounted ?? 100
  if (!Number.isSafeInteger(maxMounted) || maxMounted < 1)
    throw new RangeError('maxMounted must be a positive safe integer.')
  const maximum = size(options.maxCardSize ?? { width: 640, height: 480 })
  const estimated = size(options.estimatedSize ?? maximum)
  const host = options.measurements
  const mountCard = options.mountCard
  const shouldRender = options.shouldRender
  const makeObserver = options.resizeObserver ?? defaultObserver
  let disposed = false
  let session: {
    update(context: GraphLayerContext<N, E>): void
    stop(): void
  } | null = null

  function start(root: HTMLElement) {
    const owner = Object.freeze({})
    const cards = new Map<string, CardEntry<N, E>>()
    const measured = new Map<string, GraphId>()
    let stopped = false
    root.setAttribute('role', 'group')
    root.setAttribute('aria-label', options.label ?? 'Graph detail cards')
    root.tabIndex = -1

    function contextFor(
      entry: CardEntry<N, E>,
      layer: GraphLayerContext<N, E>
    ): HtmlNodeCardContext<N, E> {
      const epoch = entry.contentEpoch
      return Object.freeze({
        node: entry.node,
        snapshot: layer.snapshot,
        signal: entry.controller.signal,
        isCurrent: () =>
          !stopped && !entry.closed && epoch === entry.contentEpoch,
        onCleanup(cleanup: () => void) {
          if (entry.closed) cleanup()
          else entry.cleanups.push(cleanup)
        },
        invalidate: layer.invalidate
      })
    }

    function close(entry: CardEntry<N, E>) {
      if (entry.closed) return
      entry.closed = true
      entry.observationEpoch++
      const focused = entry.shell.contains(root.ownerDocument.activeElement)
      const errors: unknown[] = []
      attempt(() => entry.observer?.disconnect(), errors)
      attempt(() => entry.contentObserver?.disconnect(), errors)
      attempt(() => entry.controller.abort(), errors)
      attempt(() => entry.card?.dispose?.(), errors)
      for (const cleanup of entry.cleanups.splice(0).reverse())
        attempt(cleanup, errors)
      entry.shell.remove()
      if (focused && !stopped) root.focus({ preventScroll: true })
      if (errors.length)
        throw new AggregateError(errors, 'HTML node card cleanup failed.')
    }

    function fail(entry: CardEntry<N, E>, error: unknown): never {
      cards.delete(entry.node.key)
      const errors: unknown[] = [error]
      attempt(() => close(entry), errors)
      throw new AggregateError(errors, 'HTML node card update failed.')
    }

    function report(
      entry: CardEntry<N, E>,
      epoch: number,
      snapshot: RenderSnapshot<N, E>,
      readOffsets = true
    ) {
      if (
        stopped ||
        entry.closed ||
        epoch !== entry.observationEpoch ||
        entry.lost
      )
        return
      let { width, height } = entry
      if (readOffsets) {
        // React roots may commit after mount returns. Do not publish an empty shell
        // as a tiny replacement for a retained offscreen measurement.
        if (entry.content.offsetWidth <= 0 || entry.content.offsetHeight <= 0)
          return
        // Offsets measure the unscaled border box, regardless of camera transform.
        width = entry.shell.offsetWidth
        height = entry.shell.offsetHeight
      }
      if (!(width > 0 && height > 0)) return
      const accepted = host.updateNodeMeasurements(
        [{ id: entry.node.id, width, height }],
        {
          owner,
          claim: !entry.claimed,
          ...(snapshot.sourceVersion === undefined
            ? {}
            : { expectedSourceVersion: snapshot.sourceVersion }),
          expectedView: snapshot.view ?? null
        }
      )
      if (!accepted) {
        entry.lost = true
        entry.shell.style.visibility = 'hidden'
        return
      }
      entry.claimed = true
      entry.contentObserver?.disconnect()
      entry.contentObserver = null
      entry.width = width
      entry.height = height
      measured.set(entry.node.key, entry.node.id)
      if (
        entry.node.boundary === 'rectangle' &&
        entry.node.size.width === width &&
        entry.node.size.height === height
      ) {
        entry.shown = true
        entry.shell.style.visibility = 'visible'
      }
    }

    function update(layer: GraphLayerContext<N, E>) {
      if (stopped) return
      const snapshot = layer.snapshot
      const selected = new Set(snapshot.interaction.selectedNodeIds.map(String))
      const important = (node: RenderNode<N>) =>
        selected.has(node.key) ||
        [
          snapshot.interaction.focusedNodeId,
          snapshot.interaction.hoveredNodeId,
          snapshot.interaction.draggingNodeId
        ].some((id) => id !== null && String(id) === node.key)
      const detail =
        snapshot.displayDetail?.nodeVisuals ??
        snapshot.displayDetail?.nodeLabels ??
        'all'
      const candidates = snapshot.nodes
        .filter((node) => {
          if (
            !node.style.visible ||
            node.style.opacity <= 0 ||
            shouldRender?.(node) === false ||
            detail === 'none'
          )
            return false
          if (
            (snapshot.viewport.zoom < minZoom || detail === 'important') &&
            !important(node)
          )
            return false
          const center = worldToScreen(snapshot.viewport, node.position)
          const width =
            ((node.boundary === 'rectangle'
              ? node.size.width
              : Math.max(node.size.width, estimated.width)) *
              snapshot.viewport.zoom) /
            2
          const height =
            ((node.boundary === 'rectangle'
              ? node.size.height
              : Math.max(node.size.height, estimated.height)) *
              snapshot.viewport.zoom) /
            2
          return (
            center.x + width >= -overscan &&
            center.x - width <= snapshot.viewport.width + overscan &&
            center.y + height >= -overscan &&
            center.y - height <= snapshot.viewport.height + overscan
          )
        })
        .map((node, index) => ({ node, index }))
        .sort(
          (a, b) =>
            Number(important(b.node)) - Number(important(a.node)) ||
            a.index - b.index
        )
        .slice(0, maxMounted)
      const wanted = new Set(candidates.map(({ node }) => node.key))
      for (const [key, entry] of cards)
        if (!wanted.has(key)) {
          cards.delete(key)
          close(entry)
        }
      const known = new Set(
        host.getNodeMeasurements().map((measurement) => String(measurement.id))
      )
      for (const key of measured.keys())
        if (!known.has(key)) measured.delete(key)

      // Reading a size after each write would lay out the page for every card.
      const written: [entry: CardEntry<N, E>, readOffsets: boolean][] = []
      for (const { node, index } of candidates) {
        let entry = cards.get(node.key)
        const created = !entry
        if (!entry) {
          const shell = root.ownerDocument.createElement('div')
          const content = root.ownerDocument.createElement('div')
          shell.setAttribute('data-graphora-html-node', String(node.id))
          Object.assign(shell.style, {
            position: 'absolute',
            left: '0',
            top: '0',
            transform: 'translate(-50%,-50%)',
            width: 'max-content',
            maxWidth: `${maximum.width}px`,
            maxHeight: `${maximum.height}px`,
            overflow: 'hidden',
            borderRadius: '0',
            boxSizing: 'border-box',
            background: '#ffffff',
            visibility: 'hidden',
            pointerEvents: 'auto'
          })
          shell.append(content)
          root.append(shell)
          entry = {
            shell,
            content,
            node,
            snapshot,
            context: undefined as unknown as HtmlNodeCardContext<N, E>,
            controller: new AbortController(),
            observer: null,
            contentObserver: null,
            observationEpoch: 0,
            contentEpoch: 0,
            cleanups: [],
            claimed: false,
            lost: false,
            closed: false,
            shown: false,
            width: 0,
            height: 0
          }
          cards.set(node.key, entry)
        }
        try {
          const previous = entry.snapshot
          const contentChanged =
            entry.node.data !== node.data ||
            entry.node.attributes !== node.attributes ||
            entry.node.label !== node.label ||
            entry.node.id !== node.id
          const changedEpoch =
            created ||
            contentChanged ||
            previous.version !== snapshot.version ||
            previous.sourceVersion !== snapshot.sourceVersion ||
            previous.view?.id !== snapshot.view?.id ||
            previous.view?.version !== snapshot.view?.version
          if (!created && contentChanged) {
            entry.contentEpoch++
            entry.controller.abort()
            entry.controller = new AbortController()
          }
          const borderWidth = Math.max(0, node.style.strokeWidth)
          const changedBorder =
            Math.max(0, entry.node.style.strokeWidth) !== borderWidth
          entry.node = node
          entry.snapshot = snapshot
          entry.context = contextFor(entry, layer)
          entry.shell.style.left = `${node.position.x}px`
          entry.shell.style.top = `${node.position.y}px`
          entry.shell.style.zIndex = String(index)
          entry.shell.style.opacity = String(node.style.opacity)
          entry.shell.style.border = `${borderWidth}px solid ${node.style.stroke}`
          if (created) {
            // Some browsers miss the first ResizeObserver delivery for a
            // hidden shell when an asynchronous card commits its children.
            const Observer = root.ownerDocument.defaultView?.MutationObserver
            if (Observer) {
              const current = entry
              entry.contentObserver = new Observer(() =>
                report(current, current.observationEpoch, current.snapshot)
              )
              entry.contentObserver.observe(entry.content, {
                childList: true,
                subtree: true
              })
            }
            entry.card = mountCard(entry.content, entry.context) ?? undefined
          } else entry.card?.update?.(entry.context)
          if (changedEpoch) {
            entry.observer?.disconnect()
            entry.lost = false
            const epoch = ++entry.observationEpoch
            const current = entry
            entry.observer = makeObserver(() =>
              report(current, epoch, snapshot)
            )
            entry.observer?.observe(entry.shell)
          }
          const readOffsets =
            changedEpoch ||
            changedBorder ||
            entry.observer === null ||
            !entry.claimed ||
            entry.card?.shouldMeasureAfterUpdate?.() !== false
          written.push([entry, readOffsets])
        } catch (error) {
          fail(entry, error)
        }
      }
      for (const [entry, readOffsets] of written) {
        if (stopped || entry.closed) continue
        const { node } = entry
        try {
          report(entry, entry.observationEpoch, snapshot, readOffsets)
          const matches =
            node.boundary === 'rectangle' &&
            node.size.width === entry.width &&
            node.size.height === entry.height
          if (matches && !entry.lost) entry.shown = true
          entry.shell.style.visibility =
            !entry.lost && entry.shown ? 'visible' : 'hidden'
        } catch (error) {
          fail(entry, error)
        }
      }
    }

    function stop() {
      if (stopped) return
      stopped = true
      const errors: unknown[] = []
      for (const entry of cards.values()) attempt(() => close(entry), errors)
      cards.clear()
      attempt(() => {
        host.clearNodeMeasurements([...measured.values()], { owner })
      }, errors)
      measured.clear()
      if (errors.length)
        throw new AggregateError(errors, 'HTML node layer cleanup failed.')
    }
    const next = { update, stop }
    session = next
    // Register session cleanup before invoking user mounts, so partial mounts roll back.
    return next
  }

  return {
    id: options.id ?? 'graphora-html-nodes',
    type: 'html',
    coordinates: 'world',
    input: 'exclusive',
    mount(root, scope) {
      if (disposed) throw new Error('HTML node layer has been disposed.')
      const next = start(root)
      scope.onCleanup(() => {
        next.stop()
        if (session === next) session = null
      })
      next.update(scope)
    },
    update(_root, scope) {
      session?.update(scope)
    },
    dispose() {
      disposed = true
      session?.stop()
      session = null
    }
  }
}

function defaultObserver(callback: () => void): HtmlNodeResizeObserver | null {
  return typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(callback)
}
function nonnegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0)
    throw new RangeError(`${name} must be finite and nonnegative.`)
  return value
}
function size(value: RenderSize): RenderSize {
  if (
    !Number.isFinite(value.width) ||
    !Number.isFinite(value.height) ||
    value.width <= 0 ||
    value.height <= 0
  )
    throw new RangeError('HTML node size limits must be positive and finite.')
  return Object.freeze({ width: value.width, height: value.height })
}
function attempt(callback: () => void, errors: unknown[]) {
  try {
    callback()
  } catch (error) {
    errors.push(error)
  }
}
