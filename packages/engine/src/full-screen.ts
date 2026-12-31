import type { GraphEngine } from './graph-engine.js'
import { graphSurface } from './graph-items.js'

/** Two arrows that point into opposite corners. */
export const FULL_SCREEN_ICON = 'M9.5 6.5 13 3M9 3h4v4M6.5 9.5 3 13M3 9v4h4'

export interface FullScreen {
  /** False where the browser shows only videos in full screen, as on iPhones. */
  isAvailable(): boolean
  isActive(): boolean
  toggle(): void
  dispose(): void
}

/**
 * The color that people see behind an element. A theme can be transparent, and
 * a transparent element in full screen shows black.
 */
export function backgroundBehind(element: HTMLElement): string {
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    const { background, backgroundColor } = getComputedStyle(at)
    if (backgroundColor && !/^transparent$|[,/] *0\)$/.test(backgroundColor))
      return background || backgroundColor
  }
  // The color of an empty page, light or dark.
  return 'Canvas'
}

/**
 * Shows the graph in full screen, together with the controls in it. When the
 * controls are elsewhere on the page, the smallest element with both is shown.
 *
 * @internal
 */
export function createFullScreen<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  controls: HTMLElement,
  onChange: () => void
): FullScreen {
  const document = controls.ownerDocument
  let before: string | undefined
  let shown: HTMLElement | null = null
  const isActive = () => shown !== null && document.fullscreenElement === shown

  const find = (): HTMLElement | null => {
    const surface = graphSurface(engine)
    let element = surface
    while (element && !element.contains(controls))
      element = element.parentElement
    // The page itself would not make the graph any larger.
    return element === document.body || element === document.documentElement
      ? surface
      : element
  }
  const giveBack = () => {
    if (shown && before !== undefined) shown.style.background = before
    before = undefined
    shown = null
  }
  const change = () => {
    if (shown && !isActive()) giveBack()
    onChange()
  }
  document.addEventListener('fullscreenchange', change)

  return {
    isAvailable: () => document.fullscreenEnabled === true,
    isActive,
    toggle() {
      if (isActive()) return void document.exitFullscreen()
      const element = find()
      if (!element) return
      giveBack()
      shown = element
      before = element.style.background
      element.style.background = backgroundBehind(element)
      // The browser refuses, for example, inside a frame without permission.
      element.requestFullscreen().catch(giveBack)
    },
    dispose() {
      document.removeEventListener('fullscreenchange', change)
      if (isActive()) void document.exitFullscreen()
      giveBack()
    }
  }
}
