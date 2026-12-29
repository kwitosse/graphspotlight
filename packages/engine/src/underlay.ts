import type { GraphBackdrop, GraphRenderer } from '@graphspotlight/renderer'

interface Underlay {
  grid: {
    readonly canvas: HTMLElement
    readonly backdrop: GraphBackdrop
  } | null
  /** How many components draw own lines. */
  lines: number
  /** Has the color of the background while there is no grid. */
  backing: HTMLElement | null
  isolation: string
}

/** Own lines are elements of the page, which exported images cannot contain. */
const NOTHING: GraphBackdrop = { draw() {}, svg: () => [] }
/** Below the canvas and above the background. */
export const LINES_Z_INDEX = '-1'

const underlays = new WeakMap<object, Underlay>()

function underlayOf(renderer: object): Underlay {
  let underlay = underlays.get(renderer)
  if (!underlay) {
    underlay = { grid: null, lines: 0, backing: null, isolation: '' }
    underlays.set(renderer, underlay)
  }
  return underlay
}

type Renderer = Pick<GraphRenderer<never, never>, 'setBackdrop'>

/** The canvas stays transparent while anything lies below it. */
function apply(renderer: Renderer, { grid, lines, backing }: Underlay): void {
  if (grid) grid.canvas.style.zIndex = lines > 0 ? '-2' : ''
  if (backing) backing.style.display = grid ? 'none' : ''
  renderer.setBackdrop!(grid?.backdrop ?? (lines > 0 ? NOTHING : null))
}

/** Shows a grid below the graph, or takes it away. */
export function setGrid(renderer: Renderer, grid: Underlay['grid']): void {
  const underlay = underlayOf(renderer)
  underlay.grid = grid
  apply(renderer, underlay)
}

/**
 * Makes room for elements with `LINES_Z_INDEX` between the background and the
 * nodes. The returned functions keep the color and give the room back.
 */
export function openUnderlay(renderer: Renderer, surface: HTMLElement) {
  const underlay = underlayOf(renderer)
  if (underlay.lines++ === 0) {
    // A negative `z-index` would otherwise lie below the page around the graph.
    underlay.isolation = surface.style.isolation
    surface.style.isolation = 'isolate'
    const backing = surface.ownerDocument.createElement('div')
    backing.setAttribute('aria-hidden', 'true')
    backing.style.cssText =
      'position:absolute;inset:0;pointer-events:none;z-index:-2'
    surface.append(backing)
    underlay.backing = backing
  }
  apply(renderer, underlay)
  return {
    color(value: string) {
      const { style } = underlay.backing!
      if (style.backgroundColor !== value) style.backgroundColor = value
    },
    close() {
      if (--underlay.lines === 0) {
        surface.style.isolation = underlay.isolation
        underlay.backing?.remove()
        underlay.backing = null
      }
      apply(renderer, underlay)
    }
  }
}
