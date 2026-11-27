import type { RenderEdge, RenderSnapshot } from './contract.js'
import {
  edgePathBounds,
  resolveEdgeGeometries,
  traceEdgePath,
  type EdgePathGeometry
} from './edge-geometry.js'
import type { HtmlGraphLayer } from './layers.js'
import { inViewport } from './spatial-scene.js'
import { SvgPathBuilder } from './svg-export.js'
import type { ScreenPoint } from './viewport.js'

const svgNamespace = 'http://www.w3.org/2000/svg'

/** Serialize a resolved path in viewport CSS pixels for an SVG `d` attribute. */
export function edgePathToSvgPath(geometry: EdgePathGeometry): string {
  const path = new SvgPathBuilder()
  traceEdgePath(path, geometry)
  return path.commands.map((command) => command.join(' ')).join(' ')
}

export interface EdgeOverlayContext<NodeData = unknown, EdgeData = unknown> {
  readonly edge: RenderEdge<EdgeData>
  readonly snapshot: RenderSnapshot<NodeData, EdgeData>
  readonly geometry: EdgePathGeometry
  readonly path: string
  /** Point at the configured fraction of the rendered path length, in CSS pixels. */
  readonly anchor: ScreenPoint
  /** Aborted when this edge overlay leaves the layer. */
  readonly signal: AbortSignal
  invalidate(): void
}

export interface EdgeOverlayContent<NodeData = unknown, EdgeData = unknown> {
  update?(context: EdgeOverlayContext<NodeData, EdgeData>): void
  dispose?(): void
}

/** Set the anchor between 0 (source) and 1 (target). The default is 0.5. */
export type EdgeOverlayVisual<N = unknown, E = unknown> = {
  readonly anchor?: number
} & (
  | {
      readonly kind: 'html'
      readonly mount: (
        host: HTMLDivElement,
        context: EdgeOverlayContext<N, E>
      ) => EdgeOverlayContent<N, E> | void
      /** Defaults to true. Use false for passive content such as labels. */
      readonly interactive?: boolean
    }
  | {
      readonly kind: 'svg'
      readonly mount: (
        host: SVGGElement,
        context: EdgeOverlayContext<N, E>
      ) => EdgeOverlayContent<N, E> | void
    }
)

export interface EdgeOverlayLayerOptions<N = unknown, E = unknown> {
  readonly id?: string
  readonly overlay?: EdgeOverlayVisual<N, E>
  /** Return undefined for the default overlay or null to omit this edge. */
  readonly override?: (
    edge: RenderEdge<E>,
    snapshot: RenderSnapshot<N, E>
  ) => EdgeOverlayVisual<N, E> | null | undefined
  /** Focus destination when a focused overlay is removed. Defaults to the graph host. */
  readonly focusFallback?: (edge: RenderEdge<E>) => HTMLElement | null
}

interface Entry<N, E> {
  readonly host: HTMLDivElement | SVGGElement
  readonly kind: EdgeOverlayVisual<N, E>['kind']
  readonly mount: EdgeOverlayVisual<N, E>['mount']
  readonly controller: AbortController
  content?: EdgeOverlayContent<N, E>
  edge: RenderEdge<E>
}

/** Attach a DOM edge layer with `renderer.addLayer(createEdgeOverlayLayer(options))`. */
export function createEdgeOverlayLayer<N = unknown, E = unknown>(
  options: EdgeOverlayLayerOptions<N, E>
): HtmlGraphLayer<N, E> {
  let update: HtmlGraphLayer<N, E>['update']
  return {
    id: options.id ?? 'graphora-edge-overlays',
    type: 'html',
    coordinates: 'screen',
    input: 'exclusive',
    mount(root, scope) {
      const document = root.ownerDocument
      const graphHost = root.parentElement
      const svg = document.createElementNS(svgNamespace, 'svg')
      const ruler = document.createElementNS(svgNamespace, 'path')
      const entries = new Map<string, Entry<N, E>>()
      // Let the Canvas receive input in gaps and under decorative SVG strokes.
      root.style.pointerEvents = 'none'
      svg.style.position = 'absolute'
      svg.style.left = '0'
      svg.style.top = '0'
      svg.style.pointerEvents = 'none'
      root.appendChild(svg)

      function remove(key: string, entry: Entry<N, E>): void {
        entries.delete(key)
        const focused = entry.host.contains(document.activeElement)
        try {
          entry.controller.abort()
          entry.content?.dispose?.()
        } finally {
          entry.host.remove()
          if (focused && document.activeElement === document.body) {
            const fallback = options.focusFallback
              ? options.focusFallback(entry.edge)
              : graphHost
            fallback?.focus({ preventScroll: true })
          }
        }
      }

      scope.onCleanup(() => {
        update = undefined
        const errors: unknown[] = []
        for (const [key, entry] of entries) {
          try {
            remove(key, entry)
          } catch (error) {
            errors.push(error)
          }
        }
        if (errors.length)
          throw new AggregateError(errors, 'Edge overlay cleanup failed.')
      })

      update = (_root, { snapshot, viewport, invalidate }) => {
        const { width, height } = viewport
        svg.setAttribute('width', String(width))
        svg.setAttribute('height', String(height))
        const active = new Set<string>()
        const geometries = resolveEdgeGeometries(snapshot)
        for (const edge of snapshot.edges) {
          if (!edge.style.visible || edge.style.opacity <= 0) continue
          const replacement = options.override?.(edge, snapshot)
          const visual =
            replacement === undefined ? options.overlay : replacement
          const geometry = geometries.get(edge.key)
          if (!visual || !geometry) continue
          if (!inViewport(edgePathBounds(geometry, 1), width, height)) continue
          const path = edgePathToSvgPath(geometry)
          ruler.setAttribute('d', path)
          const fraction = visual.anchor ?? 0.5
          if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1)
            throw new RangeError('Edge overlay anchor must be between 0 and 1.')
          const point = ruler.getPointAtLength(
            ruler.getTotalLength() * fraction
          )
          const anchor = { x: point.x, y: point.y }
          if (
            visual.kind === 'html' &&
            (anchor.x < 0 ||
              anchor.x > width ||
              anchor.y < 0 ||
              anchor.y > height)
          )
            continue
          active.add(edge.key)
          let entry = entries.get(edge.key)
          if (
            entry &&
            (entry.kind !== visual.kind || entry.mount !== visual.mount)
          ) {
            remove(edge.key, entry)
            entry = undefined
          }
          const controller = entry?.controller ?? new AbortController()
          const context: EdgeOverlayContext<N, E> = {
            edge,
            snapshot,
            geometry,
            path,
            anchor,
            signal: controller.signal,
            invalidate
          }
          if (entry) {
            entry.edge = edge
            positionHtml(entry.host, visual, anchor)
            entry.content?.update?.(context)
          } else {
            const host =
              visual.kind === 'html'
                ? document.createElement('div')
                : document.createElementNS(svgNamespace, 'g')
            entry = {
              host,
              controller,
              edge,
              kind: visual.kind,
              mount: visual.mount
            }
            entries.set(edge.key, entry)
            positionHtml(host, visual, anchor)
            if (visual.kind === 'html') root.appendChild(host)
            else svg.appendChild(host)
            try {
              const content =
                visual.kind === 'html'
                  ? visual.mount(host as HTMLDivElement, context)
                  : visual.mount(host as SVGGElement, context)
              if (content) entry.content = content
            } catch (error) {
              remove(edge.key, entry)
              throw error
            }
          }
        }
        for (const [key, entry] of entries) {
          if (!active.has(key)) remove(key, entry)
        }
      }
      update(root, scope)
    },
    update(root, context) {
      update?.(root, context)
    }
  }
}

function positionHtml<N, E>(
  host: HTMLDivElement | SVGGElement,
  visual: EdgeOverlayVisual<N, E>,
  anchor: ScreenPoint
): void {
  if (visual.kind !== 'html') return
  host.style.position = 'absolute'
  host.style.width = 'max-content'
  host.style.left = `${anchor.x}px`
  host.style.top = `${anchor.y}px`
  host.style.transform = 'translate(-50%, -50%)'
  host.style.pointerEvents = visual.interactive === false ? 'none' : 'auto'
}
