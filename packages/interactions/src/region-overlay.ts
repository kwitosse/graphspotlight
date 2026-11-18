import type { GraphRegionEvent } from './region-selection.js'

export interface GraphRegionOverlay {
  update(event: GraphRegionEvent): void
  dispose(): void
}

/** Optional feedback on a positioned graph surface; never receives pointer events. */
export function createGraphRegionOverlay(
  surface: HTMLElement
): GraphRegionOverlay {
  const ns = 'http://www.w3.org/2000/svg'
  let svg: SVGSVGElement | null = surface.ownerDocument.createElementNS(
      ns,
      'svg'
    ),
    shape: SVGPathElement | null = surface.ownerDocument.createElementNS(
      ns,
      'path'
    ),
    regionId = 0
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('data-graphora-region', '')
  svg.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;display:none;overflow:hidden'
  shape.setAttribute('fill', '#2563eb')
  shape.setAttribute('fill-opacity', '0.12')
  shape.setAttribute('fill-rule', 'evenodd')
  shape.setAttribute('stroke', '#2563eb')
  shape.setAttribute('stroke-width', '1.5')
  shape.setAttribute('stroke-dasharray', '5 3')
  svg.append(shape)
  surface.append(svg)
  return Object.freeze({
    update(event: GraphRegionEvent) {
      if (!svg || !shape || event.regionId < regionId) return
      regionId = event.regionId
      if (
        !['started', 'updated'].includes(event.phase) ||
        !event.state ||
        !event.viewport
      ) {
        svg.style.display = 'none'
        shape.removeAttribute('d')
        return
      }
      const { state, viewport } = event
      if (
        state.screenPoints.length > 2048 ||
        ![viewport.width, viewport.height].every(
          (axis) => Number.isFinite(axis) && axis > 0 && axis <= 1_000_000
        )
      )
        throw new RangeError('Invalid region overlay geometry.')
      const points =
        state.mode === 'rectangle' && state.screenBounds
          ? [
              { x: state.screenBounds.minX, y: state.screenBounds.minY },
              { x: state.screenBounds.maxX, y: state.screenBounds.minY },
              { x: state.screenBounds.maxX, y: state.screenBounds.maxY },
              { x: state.screenBounds.minX, y: state.screenBounds.maxY }
            ]
          : state.screenPoints
      if (
        points.some(
          (p) =>
            !Number.isFinite(p.x) ||
            !Number.isFinite(p.y) ||
            p.x < 0 ||
            p.y < 0 ||
            p.x > viewport.width ||
            p.y > viewport.height
        )
      )
        throw new RangeError('Invalid region overlay point.')
      svg.setAttribute('viewBox', `0 0 ${viewport.width} ${viewport.height}`)
      shape.setAttribute(
        'd',
        points
          .map((p, index) => `${index ? 'L' : 'M'}${p.x} ${p.y}`)
          .join(' ') + (points.length >= 3 ? ' Z' : '')
      )
      svg.style.display = 'block'
    },
    dispose() {
      svg?.remove()
      svg = null
      shape = null
    }
  })
}
