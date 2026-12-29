import type { GraphRenderer, ScreenPoint } from '@graphspotlight/renderer'
import {
  graphScreenPoint,
  OnDemandCanvasGraphRenderer,
  screenToWorld
} from '@graphspotlight/renderer/internal'

import { createRenderSnapshot } from './engine-render-snapshot.js'
import { backgroundBehind } from './full-screen.js'
import type { GraphEngine } from './graph-engine.js'
import { create, graphSurface } from './graph-items.js'

export interface GraphLensOptions<NodeData = unknown, EdgeData = unknown> {
  /** How much larger the lens shows the graph. Defaults to 2.5. */
  readonly magnification?: number
  /** Width and height in CSS pixels. Defaults to 220. */
  readonly size?: number
  /**
   * Draws the picture in the lens. Only needed for own drawings and layers: make
   * another renderer with the same options as that of the graph. It belongs to
   * the lens, which destroys it at the end.
   */
  readonly renderer?: GraphRenderer<NodeData, EdgeData>
}

/**
 * A round lens that follows the mouse and shows the graph below it larger, with
 * names that have no room in the whole picture. The camera stays where it is,
 * and clicks go through the lens. It hides while a button is pressed, and
 * fingers do not get one, because they would cover it. Returns a function that
 * takes it away. Call it once the graph is on the page.
 */
export function attachGraphLens<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  options: GraphLensOptions<NodeData, EdgeData> = {}
): () => void {
  const { magnification = 2.5, size = 220 } = options
  if (!(magnification > 1 && Number.isFinite(magnification)))
    throw new RangeError('The magnification of a lens must be larger than 1.')
  if (!(size > 0 && Number.isFinite(size)))
    throw new RangeError('The size of a lens must be a positive number.')
  const surface = graphSurface(engine)
  if (!surface) throw new Error('Show the graph before you attach a lens.')
  const document = surface.ownerDocument
  const window = document.defaultView!
  const glass = create(
    document,
    'div',
    `position:absolute;left:0;top:0;box-sizing:content-box;width:${size}px;height:${size}px;border:2px solid;border-radius:50%;overflow:hidden;pointer-events:none;z-index:90;visibility:hidden;box-shadow:0 4px 16px rgb(0 0 0 / 25%);`
  )
  // It repeats what the page already has.
  glass.setAttribute('aria-hidden', 'true')
  surface.append(glass)
  const renderer =
    options.renderer ?? new OnDemandCanvasGraphRenderer<NodeData, EdgeData>()
  renderer.mount(glass)
  renderer.resize({ width: size, height: size })
  // Images that arrive later, for example.
  renderer.setInvalidationHandler?.(() => plan())

  let pointer: ScreenPoint | null = null
  let frame = 0
  const draw = () => {
    frame = 0
    glass.style.visibility = pointer ? 'visible' : 'hidden'
    if (!pointer) return
    const theme = engine.getTheme()
    glass.style.borderColor = theme.edge.stroke
    glass.style.background = backgroundBehind(surface)
    glass.style.transform = `translate(${pointer.x - size / 2 - 2}px,${pointer.y - size / 2 - 2}px)`
    const scene = createRenderSnapshot(engine['state'])
    const { viewport } = scene
    const zoom = viewport.zoom * magnification
    renderer.render({
      ...scene,
      viewport: {
        ...viewport,
        width: size,
        height: size,
        center: screenToWorld(viewport, pointer),
        zoom,
        maxZoom: Math.max(zoom, viewport.maxZoom)
      }
    })
  }
  const plan = () => {
    if (!frame) frame = window.requestAnimationFrame(draw)
  }
  const follow = (event: PointerEvent) => {
    const isOn =
      event.type === 'pointermove' &&
      event.pointerType !== 'touch' &&
      event.buttons === 0
    pointer = isOn ? graphScreenPoint(surface, event) : null
    plan()
  }
  const events = ['pointermove', 'pointerdown', 'pointerleave'] as const
  for (const type of events) surface.addEventListener(type, follow)
  const stopRender = engine.onLifecycle('render:after', () => {
    if (pointer) plan()
  })
  const stopDestroy = engine.onLifecycle('engine:destroyed', () => dispose())

  let active = true
  const dispose = () => {
    if (!active) return
    active = false
    window.cancelAnimationFrame(frame)
    stopRender()
    stopDestroy()
    for (const type of events) surface.removeEventListener(type, follow)
    renderer.setInvalidationHandler?.(null)
    if (renderer.destroy) renderer.destroy()
    else renderer.unmount()
    glass.remove()
  }
  return dispose
}
