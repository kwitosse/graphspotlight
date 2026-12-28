import { raiseFontVersion } from './font-loads.js'

/** What drawing takes from the page, besides the canvas that it draws on. */
export interface CanvasTools {
  /** Measures text. Each caller sets the font and the alignment. */
  readonly ruler: CanvasRenderingContext2D
  readonly Path2D?: typeof Path2D
}

let ruler: CanvasRenderingContext2D | null | undefined
/** Undefined where the page draws with its own class. */
export let ServerPath2D: typeof Path2D | undefined

/** Replaces the tools of the page, for a server that has none. */
export function setCanvasTools(tools: CanvasTools | null): void {
  ruler = tools?.ruler
  ServerPath2D = tools?.Path2D
  // Text can now have another width.
  raiseFontVersion()
}

/** Nothing without a page, such as on a server without tools. */
export function textRuler(): CanvasRenderingContext2D | null | undefined {
  if (ruler === undefined && typeof document !== 'undefined')
    ruler = document.createElement('canvas').getContext?.('2d') ?? null
  return ruler
}
