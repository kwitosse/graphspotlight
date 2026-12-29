import {
  createCanvasImageCache,
  type CanvasImageCache
} from '@graphspotlight/renderer'
import { NODE_IMAGE_LIMITS } from '@graphspotlight/renderer/internal'

import { pixelsOf } from './image-size.js'
import type { GraphServerCanvas } from './surface.js'

/** Loads the file behind an image URL of a node. */
export type GraphServerImageLoader = (
  url: string,
  signal: AbortSignal
) => Promise<ArrayBuffer | Uint8Array>

export interface ServerImages {
  readonly cache: CanvasImageCache
  /** URLs of the images that are not in the picture. */
  readonly missing: ReadonlySet<string>
  /** Resolves with false when nothing was loading. */
  settle(): Promise<boolean>
}

function readDataUrl(url: string): Uint8Array {
  const comma = url.indexOf(',')
  const body = decodeURIComponent(url.slice(comma + 1))
  return /;base64$/i.test(url.slice(0, comma))
    ? Uint8Array.from(atob(body), (character) => character.charCodeAt(0))
    : new TextEncoder().encode(body)
}

/**
 * Images in the data can name any address, also one inside the network of the
 * server. So only the app loads them. Images inside the data need no request.
 */
export function createServerImages(
  canvas: GraphServerCanvas | undefined,
  load: GraphServerImageLoader | undefined
): ServerImages {
  const missing = new Set<string>()
  const pending = new Set<Promise<unknown>>()
  let room: number = NODE_IMAGE_LIMITS.maxTotalPixels
  const read = async (url: string, signal: AbortSignal) => {
    if (!canvas)
      throw new Error('Images in an SVG from a server need the canvas option.')
    const isInline = /^data:/i.test(url)
    if (!isInline && !load)
      throw new Error('Pass loadImage to load images on a server.')
    const file = isInline ? readDataUrl(url) : await load!(url, signal)
    // Only bytes. A text would be read as a path or an address.
    const bytes = file instanceof Uint8Array ? file : new Uint8Array(file)
    // Checked before decoding, because a small file can unpack to gigabytes.
    const pixels = pixelsOf(bytes)
    if (pixels === undefined)
      throw new Error('This image format is not supported on a server.')
    if (pixels > Math.min(room, NODE_IMAGE_LIMITS.maxImagePixels))
      throw new RangeError('The image has too many pixels.')
    room -= pixels
    const image = await canvas.loadImage(bytes)
    return {
      source: image as unknown as CanvasImageSource,
      width: image.width,
      height: image.height,
      exportReady: true
    }
  }
  const cache = createCanvasImageCache({ ...NODE_IMAGE_LIMITS, load: read })
  return {
    cache: {
      get size() {
        return cache.size
      },
      get retainedPixels() {
        return cache.retainedPixels
      },
      acquire(url) {
        try {
          const asset = cache.acquire(url)
          const settled = new Promise<void>((resolve) => {
            const check = () => {
              const { status } = asset.getState()
              if (status === 'loading') return
              if (status === 'ready') missing.delete(url)
              else if (status === 'error') missing.add(url)
              resolve()
            }
            asset.subscribe(check)
            check()
          })
          pending.add(settled)
          void settled.then(() => pending.delete(settled))
          return asset
        } catch (error) {
          // There is no room for more images.
          missing.add(url)
          throw error
        }
      },
      dispose: () => cache.dispose()
    },
    missing,
    async settle() {
      if (pending.size === 0) return false
      await Promise.all(pending)
      return true
    }
  }
}
