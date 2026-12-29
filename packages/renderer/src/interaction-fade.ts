import type { InteractionRenderState, RenderSnapshot } from './contract.js'

/** Larger graphs change at once, so that feedback never waits for a fade. */
export const MAX_FADE_ITEMS = 2000

/** A part of the canvas, in bitmap pixels. */
export interface FadeRegion {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * Blends the picture before a hover, focus, selection or highlight change, or
 * before a step of a timeline, into the picture after it. It works on finished
 * pixels, so its cost depends on the size of the part that changes and not on
 * how many items change their look.
 */
export class InteractionFade {
  private before: HTMLCanvasElement | null = null
  private after: HTMLCanvasElement | null = null
  private isWanted = false
  /** What the next fade changes, once its first picture is kept. */
  private region: FadeRegion | null = null
  private stop: (() => void) | null = null
  /** A part that a stopped fade left half blended. */
  private unfinished: FadeRegion | null = null

  constructor(readonly durationMs: number) {}

  /** Whether a change is one that fades in on this page. */
  fades(
    surface: HTMLCanvasElement,
    from: RenderSnapshot | null,
    to: RenderSnapshot
  ): boolean {
    const view = surface.ownerDocument?.defaultView
    return (
      this.durationMs > 0 &&
      from !== null &&
      typeof view?.requestAnimationFrame === 'function' &&
      sameFrame(from, to) &&
      (blendsItems(from, to) || onlyInteractionChanged(from, to)) &&
      view.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true
    )
  }

  /** Whether the next change may fade. `keep` has to follow before it paints. */
  prepare(
    surface: HTMLCanvasElement,
    from: RenderSnapshot | null,
    to: RenderSnapshot
  ): void {
    this.region = null
    this.isWanted = this.fades(surface, from, to)
    this.cancel()
  }

  /**
   * Keeps what the canvas shows now. `changed` is the part that gets a new
   * paint, or null for all of it. The rest has its final look afterwards.
   */
  keep(
    surface: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    changed: FadeRegion | null
  ): void {
    const { unfinished } = this
    this.unfinished = null
    if (this.isWanted) {
      const region = changed
        ? union(changed, unfinished)
        : { x: 0, y: 0, width: surface.width, height: surface.height }
      this.before = copyCanvas(surface, this.before, region)
      this.region = this.before && region
    }
    if (changed && unfinished && this.after)
      put(context, unfinished, [[this.after, 1]])
  }

  /** Start from the kept picture after the canvas has its final content. */
  start(surface: HTMLCanvasElement, context: CanvasRenderingContext2D): void {
    const { region, before } = this
    this.region = null
    if (!region || !before) return
    const after = (this.after = copyCanvas(surface, this.after, region))
    const view = surface.ownerDocument.defaultView
    if (
      !after ||
      !view ||
      before.width !== after.width ||
      before.height !== after.height
    )
      return
    let started: number | undefined
    let handle = 0
    const step = (time: number) => {
      started ??= time
      const elapsed = Math.min(1, (time - started) / this.durationMs)
      if (elapsed >= 1) {
        this.stop = this.unfinished = null
        put(context, region, [[after, 1]])
        return
      }
      // Fast at first, so that the response feels immediate.
      const progress = 1 - (1 - elapsed) ** 3
      put(context, region, [
        [before, 1 - progress],
        [after, progress]
      ])
      handle = view.requestAnimationFrame(step)
    }
    put(context, region, [[before, 1]])
    handle = view.requestAnimationFrame(step)
    this.unfinished = region
    this.stop = () => view.cancelAnimationFrame(handle)
  }

  cancel(): void {
    this.stop?.()
    this.stop = null
  }

  clear(): void {
    this.cancel()
    this.isWanted = false
    this.region = this.unfinished = null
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

function union(a: FadeRegion, b: FadeRegion | null): FadeRegion {
  if (!b || b.width === 0) return a
  if (a.width === 0) return b
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y
  }
}

/** Replaces a part of the canvas by the sum of pictures. */
function put(
  context: CanvasRenderingContext2D,
  { x, y, width, height }: FadeRegion,
  pictures: readonly (readonly [HTMLCanvasElement, number])[]
): void {
  context.save()
  context.setTransform(1, 0, 0, 1, 0, 0)
  // Adding all parts blends exactly, also on a see-through background.
  context.clearRect(x, y, width, height)
  context.globalCompositeOperation = 'lighter'
  for (const [picture, share] of pictures) {
    context.globalAlpha = share
    context.drawImage(picture, 0, 0, width, height, x, y, width, height)
  }
  context.restore()
}

/** Copy into a reused canvas. Null where the page cannot create one. */
function copyCanvas(
  source: HTMLCanvasElement,
  target: HTMLCanvasElement | null,
  { x, y, width, height }: FadeRegion
): HTMLCanvasElement | null {
  if (!width || !height) return null
  const canvas = target ?? source.ownerDocument.createElement('canvas')
  const context = canvas.getContext?.('2d')
  if (!context) return null
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  context.globalCompositeOperation = 'copy'
  context.drawImage(source, x, y, width, height, 0, 0, width, height)
  return canvas
}
