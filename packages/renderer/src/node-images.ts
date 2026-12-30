import type {
  CanvasImageAsset,
  CanvasImageCache,
  CanvasImageState
} from './image-assets.js'
import { warnLater, warnOnce } from './color-warning.js'

/** Limits for the images of a whole graph, such as a photo on each node. */
export const NODE_IMAGE_LIMITS = {
  maxEntries: 1000,
  maxImagePixels: 16_000_000,
  maxTotalPixels: 64_000_000
} as const

// Most graphs have no images, so the cache loads with the first one. It is kept
// here, so that later graphs start without a delay.
let cacheModule: typeof import('./image-assets.js') | undefined

/**
 * Loads the images that node styles name. Nodes with one URL share the image.
 * When the cache is full, images that were not drawn for longest make room.
 */
export class NodeImages {
  /** In the order of last use. */
  private readonly assets = new Map<string, CanvasImageAsset>()
  private readonly drawn = new Set<string>()
  private readonly full = new Set<string>()
  private own: CanvasImageCache | null = null
  private loadingCache = false
  private destroyed = false
  /** Leaves out the images that would make an export fail. */
  exporting = false

  constructor(
    private readonly invalidate: () => void,
    private readonly shared?: CanvasImageCache,
    private readonly withoutCors?: boolean
  ) {}

  /** The image, if it is there and allowed in what is painted now. */
  ready(
    state: CanvasImageState | undefined
  ): Extract<CanvasImageState, { status: 'ready' }> | undefined {
    return state?.status === 'ready' && (state.exportReady || !this.exporting)
      ? state
      : undefined
  }

  /** Call before each frame, so that images of this frame stay loaded. */
  beginFrame(): void {
    this.drawn.clear()
  }

  peek(url: string): CanvasImageState | undefined {
    return this.assets.get(url)?.getState()
  }

  /** Start loading an image that may be needed soon, if there is room. */
  request(url: string): void {
    if (this.assets.has(url) || this.full.has(url)) return
    const cache = this.cache()
    if (cache) this.acquire(cache, url, false)
  }

  /** The state of an image that is drawn now. Loads it at first. */
  use(url: string): CanvasImageState | undefined {
    const cache = this.cache()
    if (!cache) return { status: 'loading', url, exportReady: false }
    const asset = this.assets.get(url) ?? this.acquire(cache, url, true)
    if (!asset) return undefined
    if (!this.drawn.has(url)) {
      this.drawn.add(url)
      this.assets.delete(url)
      this.assets.set(url, asset)
    }
    return asset.getState()
  }

  /** Undefined until the code of the renderer's own cache is there. */
  private cache(): CanvasImageCache | undefined {
    if (this.shared) return this.shared
    if (cacheModule)
      return (this.own ??= cacheModule.createCanvasImageCache({
        ...NODE_IMAGE_LIMITS,
        withoutCors: this.withoutCors
      }))
    if (!this.loadingCache) {
      this.loadingCache = true
      import('./image-assets.js').then(
        (loaded) => {
          cacheModule = loaded
          if (!this.destroyed) this.invalidate()
        },
        (error: unknown) => {
          // Tried again with the next frame that needs an image.
          this.loadingCache = false
          warnOnce(
            `could not load the code for node images: ${error instanceof Error ? error.message : String(error)}`
          )
        }
      )
    }
    return undefined
  }

  private acquire(
    cache: CanvasImageCache,
    url: string,
    needed: boolean
  ): CanvasImageAsset | undefined {
    for (;;)
      try {
        const asset = cache.acquire(url)
        this.full.delete(url)
        this.assets.set(url, asset)
        asset.subscribe((state) => {
          if (state.status === 'error') {
            const { message } = state.error
            warnLater((texts) => texts.failedImage(url, message))
          }
          if (state.status === 'ready' || state.status === 'error')
            this.invalidate()
        })
        return asset
      } catch (error) {
        const oldest = needed ? this.assets.keys().next().value : undefined
        if (
          error instanceof RangeError &&
          oldest !== undefined &&
          !this.drawn.has(oldest)
        ) {
          this.assets.get(oldest)?.dispose()
          this.assets.delete(oldest)
          continue
        }
        this.full.add(url)
        if (needed) warnLater((texts) => texts.refusedImage(error))
        return undefined
      }
  }

  /** Give up the images. The renderer's own cache may keep them for reuse. */
  release(): void {
    for (const asset of this.assets.values()) asset.dispose()
    this.assets.clear()
    this.drawn.clear()
    this.full.clear()
  }

  destroy(): void {
    this.destroyed = true
    this.release()
    this.own?.dispose()
    this.own = null
  }
}
