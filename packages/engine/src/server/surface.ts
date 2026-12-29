import type { CanvasTools } from '@graphspotlight/renderer/internal'

import type { FontRuler, LoadedFont } from './font-ruler.js'

/**
 * The parts of `@napi-rs/canvas` that pictures need. Pass the whole module:
 * `canvas: await import('@napi-rs/canvas')`.
 */
export interface GraphServerCanvas {
  createCanvas(width: number, height: number): object
  /** Reads a picture from the bytes of its file. */
  loadImage(
    data: Uint8Array
  ): Promise<{ readonly width: number; readonly height: number }>
  readonly GlobalFonts: {
    readonly families: readonly unknown[]
    register(
      data: Uint8Array,
      family?: string,
      descriptors?: { readonly weight?: string }
    ): object | null
    remove(key: never): boolean
  }
  readonly Path2D: new (path?: string) => object
}

/** An element without a page that the renderer can mount into. */
export interface ServerSurface {
  readonly container: HTMLElement
  readonly tools: CanvasTools
  dispose(): void
}

function createContainer(
  size: { readonly width: number; readonly height: number },
  createCanvas: () => object
): HTMLElement {
  const document = {
    createElement(name: string) {
      if (name !== 'canvas')
        throw new Error(
          `A picture without a browser has no <${name}> elements. Only Canvas layers can be drawn.`
        )
      return Object.assign(createCanvas(), {
        style: {},
        ownerDocument: document,
        setAttribute() {},
        remove() {}
      })
    }
  }
  return {
    ownerDocument: document,
    style: {},
    children: [],
    clientWidth: size.width,
    clientHeight: size.height,
    appendChild() {}
  } as unknown as HTMLElement
}

/** Measures text and ignores all drawing. SVG needs no more. */
export function createMeasuringSurface(
  size: { readonly width: number; readonly height: number },
  ruler: FontRuler
): ServerSurface {
  const nothing = () => undefined
  const createContext = () => {
    const state: Record<PropertyKey, unknown> = {
      font: '10px sans-serif',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      direction: 'ltr',
      measureText: (text: string) =>
        ruler.metrics(text, String(state.font), String(state.textBaseline)),
      createLinearGradient: () => ({ addColorStop: nothing }),
      createRadialGradient: () => ({ addColorStop: nothing }),
      createConicGradient: () => ({ addColorStop: nothing })
    }
    return new Proxy(state, {
      // Drawing layers may call any method. Unknown fields are unsupported ones.
      get: (target, key) =>
        key in target ? target[key] : DRAWING.has(key) ? nothing : undefined
    }) as unknown as CanvasRenderingContext2D
  }
  return {
    container: createContainer(size, () => ({
      width: 1,
      height: 1,
      getContext: createContext,
      toDataURL() {
        throw new Error(
          'This part of the SVG is a picture, which needs the canvas option.'
        )
      }
    })),
    tools: { ruler: createContext() },
    dispose() {}
  }
}

const DRAWING: ReadonlySet<PropertyKey> = new Set([
  'arc',
  'arcTo',
  'beginPath',
  'bezierCurveTo',
  'clearRect',
  'clip',
  'closePath',
  'createPattern',
  'drawImage',
  'ellipse',
  'fill',
  'fillRect',
  'fillText',
  'getTransform',
  'lineTo',
  'moveTo',
  'putImageData',
  'quadraticCurveTo',
  'rect',
  'resetTransform',
  'restore',
  'rotate',
  'roundRect',
  'save',
  'scale',
  'setLineDash',
  'setTransform',
  'stroke',
  'strokeRect',
  'strokeText',
  'transform',
  'translate'
])

/** Draws with a canvas for Node.js. */
export function createDrawingSurface(
  size: { readonly width: number; readonly height: number },
  { createCanvas, GlobalFonts, Path2D: PathClass }: GraphServerCanvas,
  fonts: readonly LoadedFont[],
  ruler: FontRuler
): ServerSurface {
  const keys: object[] = []
  const dispose = () => {
    for (const key of keys.splice(0)) GlobalFonts.remove(key as never)
  }
  try {
    for (const { data, family, weight } of fonts) {
      const key = GlobalFonts.register(data, family, { weight: String(weight) })
      if (!key) throw new TypeError(`The font "${family}" could not be loaded.`)
      keys.push(key)
    }
    if (GlobalFonts.families.length === 0)
      throw new Error(
        'This machine has no fonts, so the picture would have no text. Pass a font file in fonts.'
      )
    const create = () => {
      const canvas = createCanvas(1, 1) as HTMLCanvasElement
      const getContext = canvas.getContext.bind(canvas) as (
        type: '2d'
      ) => CanvasRenderingContext2D
      return Object.assign(canvas, {
        getContext() {
          const context = getContext('2d')
          const { fillText, strokeText, measureText } = context
          const prepare = () => {
            // Without it, letters stand where they would with one pixel per CSS
            // pixel. A new canvas size resets it, so it is set every time.
            context.textRendering = 'geometricPrecision'
          }
          return Object.assign(context, {
            fillText(...text: Parameters<typeof fillText>) {
              prepare()
              fillText.apply(context, text)
            },
            strokeText(...text: Parameters<typeof strokeText>) {
              prepare()
              strokeText.apply(context, text)
            },
            measureText(text: string) {
              prepare()
              ruler.check(text, context.textBaseline)
              return measureText.call(context, text)
            }
          })
        }
      })
    }
    return {
      container: createContainer(size, create),
      tools: {
        ruler: create().getContext(),
        Path2D: PathClass as typeof Path2D
      },
      dispose
    }
  } catch (error) {
    dispose()
    throw error
  }
}
