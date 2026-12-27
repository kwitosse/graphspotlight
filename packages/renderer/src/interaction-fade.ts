import type { InteractionRenderState, RenderSnapshot } from './contract.js'

/** Larger graphs change at once, so that feedback never waits for a fade. */
export const MAX_FADE_ITEMS = 2000

/**
 * Blends the picture before a hover, focus, selection or highlight change, or
 * before a step of a timeline, into the picture after it. It works on finished pixels, so its cost depends on the
 * canvas size and not on how many items change their look.
 */
export class InteractionFade {
  private before: HTMLCanvasElement | null = null
  private after: HTMLCanvasElement | null = null
  private captured = false
  private stop: (() => void) | null = null

  constructor(private readonly durationMs: number) {}

  /** Keep what the canvas shows now, if the next change may fade. */
  capture(
    surface: HTMLCanvasElement,
    from: RenderSnapshot | null,
    to: RenderSnapshot
  ): void {
    const view = surface.ownerDocument?.defaultView
    if (
      this.durationMs > 0 &&
      from !== null &&
      typeof view?.requestAnimationFrame === 'function' &&
      sameFrame(from, to) &&
      (blendsItems(from, to) || onlyInteractionChanged(from, to)) &&
      view.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true
    ) {
      this.before = copyCanvas(surface, this.before)
      this.captured = this.before !== null
    } else this.captured = false
    this.cancel()
  }

  /** Start from the kept picture after the canvas has its final content. */
  start(surface: HTMLCanvasElement, context: CanvasRenderingContext2D): void {
    if (!this.captured) return
    this.captured = false
    const after = (this.after = copyCanvas(surface, this.after))
    const before = this.before
    const view = surface.ownerDocument.defaultView
    if (
      !after ||
      !before ||
      !view ||
      before.width !== after.width ||
      before.height !== after.height
    )
      return
    const draw = (progress: number) => {
      context.save()
      context.setTransform(1, 0, 0, 1, 0, 0)
      // Adding both parts blends exactly, also on a see-through background.
      context.globalCompositeOperation = 'copy'
      context.globalAlpha = 1 - progress
      context.drawImage(before, 0, 0)
      context.globalCompositeOperation = 'lighter'
      context.globalAlpha = progress
      context.drawImage(after, 0, 0)
      context.restore()
    }
    let started: number | undefined
    let handle = 0
    const step = (time: number) => {
      started ??= time
      const elapsed = Math.min(1, (time - started) / this.durationMs)
      if (elapsed >= 1) {
        this.stop = null
        context.save()
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.globalCompositeOperation = 'copy'
        context.globalAlpha = 1
        context.drawImage(after, 0, 0)
        context.restore()
        return
      }
      // Fast at first, so that the response feels immediate.
      draw(1 - (1 - elapsed) ** 3)
      handle = view.requestAnimationFrame(step)
    }
    draw(0)
    handle = view.requestAnimationFrame(step)
    this.stop = () => view.cancelAnimationFrame(handle)
  }

  cancel(): void {
    this.stop?.()
    this.stop = null
  }

  clear(): void {
    this.cancel()
    this.captured = false
    for (const canvas of [this.before, this.after])
      if (canvas) canvas.width = canvas.height = 0
    this.before = this.after = null
  }
}

export function sameFrame(from: RenderSnapshot, to: RenderSnapshot): boolean {
  const a = from.viewport,
    b = to.viewport
  return (
    from.theme.backgroundColor === to.theme.backgroundColor &&
    a.width === b.width &&
    a.height === b.height &&
    a.zoom === b.zoom &&
    a.center.x === b.center.x &&
    a.center.y === b.center.y
  )
}

function blendsItems(from: RenderSnapshot, to: RenderSnapshot): boolean {
  return to.blend === true && from.view?.version !== to.view?.version
}

function onlyInteractionChanged(
  from: RenderSnapshot,
  to: RenderSnapshot
): boolean {
  return (
    from.nodes.length === to.nodes.length &&
    from.edges.length === to.edges.length &&
    to.nodes.length + to.edges.length <= MAX_FADE_ITEMS &&
    to.nodes.every((node, index) => {
      const old = from.nodes[index]
      return (
        node === old ||
        (node.key === old.key &&
          node.position.x === old.position.x &&
          node.position.y === old.position.y)
      )
    }) &&
    !sameInteraction(from.interaction, to.interaction)
  )
}

function sameInteraction(
  a: InteractionRenderState,
  b: InteractionRenderState
): boolean {
  return (Object.keys(b) as (keyof InteractionRenderState)[]).every((key) => {
    const old = a[key],
      value = b[key]
    return Array.isArray(old) && Array.isArray(value)
      ? old.length === value.length &&
          old.every((id, index) => id === value[index])
      : old === value
  })
}

/** Copy into a reused canvas. Null where the page cannot create one. */
function copyCanvas(
  source: HTMLCanvasElement,
  target: HTMLCanvasElement | null
): HTMLCanvasElement | null {
  if (!source.width || !source.height) return null
  const canvas = target ?? source.ownerDocument.createElement('canvas')
  const context = canvas.getContext?.('2d')
  if (!context) return null
  if (canvas.width !== source.width) canvas.width = source.width
  if (canvas.height !== source.height) canvas.height = source.height
  context.globalCompositeOperation = 'copy'
  context.drawImage(source, 0, 0)
  return canvas
}
