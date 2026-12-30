export interface LoadedCanvasImage {
  readonly source: CanvasImageSource
  readonly width: number
  readonly height: number
  /**
   * Loader attestation: drawing this source must preserve origin-clean export.
   * `false` is an error unless the cache has `withoutCors`.
   */
  readonly exportReady: boolean
  dispose?(): void
}

export type CanvasImageState =
  | {
      readonly status: 'loading'
      readonly url: string
      readonly exportReady: false
    }
  | {
      readonly status: 'ready'
      readonly url: string
      /** False only with `withoutCors`: an export leaves the image out. */
      readonly exportReady: boolean
      readonly source: CanvasImageSource
      readonly width: number
      readonly height: number
    }
  | {
      readonly status: 'error'
      readonly url: string
      readonly exportReady: false
      readonly error: Error
    }
  | {
      readonly status: 'cancelled' | 'disposed'
      readonly url: string
      readonly exportReady: false
    }

export interface CanvasImageAsset {
  readonly url: string
  getState(): CanvasImageState
  subscribe(listener: (state: CanvasImageState) => void): () => void
  /** Retry a failed shared entry; a concurrent retry coalesces with its load. */
  retry(): void
  cancel(): void
  dispose(): void
}

export interface CanvasImageCacheOptions {
  readonly maxEntries?: number
  readonly maxImagePixels?: number
  readonly maxTotalPixels?: number
  /** Decode static images once at their intrinsic pixel size in the default loader. */
  readonly rasterize?: boolean
  /**
   * Also show images from servers that do not let other websites read them
   * (CORS). Only the `image` of a node style can show such an image, and an
   * export leaves it out.
   */
  readonly withoutCors?: boolean
  readonly load?: (
    url: string,
    signal: AbortSignal
  ) => Promise<LoadedCanvasImage>
  /** Observer/cleanup failures are isolated from resource state transitions. */
  readonly onObserverError?: (error: unknown) => void
}

export interface CanvasImageCache {
  readonly size: number
  readonly retainedPixels: number
  acquire(url: string): CanvasImageAsset
  dispose(): void
}

interface Consumer {
  notify(state: CanvasImageState): void
  close(): void
}
interface Entry {
  readonly url: string
  state: CanvasImageState
  readonly consumers: Set<Consumer>
  controller: AbortController
  generation: number
  touched: number
  loaded?: LoadedCanvasImage
}

interface AssetOwner {
  getState(): CanvasImageState
  retry(): void
  release(consumer: Consumer): void
  report(error: unknown): void
}
interface AssetListener {
  callback: ((state: CanvasImageState) => void) | null
}
type AssetListeners = Map<(state: CanvasImageState) => void, AssetListener>
interface AssetCell {
  readonly url: string
  owner: AssetOwner | null
  terminal: CanvasImageState | null
  readonly listeners: AssetListeners
  consumer?: Consumer
}

// These factories live outside the cache/acquire lexical scope. Retained terminal
// facades and unsubscribe functions must not keep a cache, entry or loader alive.
function unsubscribeAssetListener(
  listeners: AssetListeners,
  listener: AssetListener
): () => void {
  return () => {
    if (listener.callback) listeners.delete(listener.callback)
    listener.callback = null
  }
}

function emitAssetState(
  cell: AssetCell,
  state: CanvasImageState,
  report: AssetOwner['report']
) {
  for (const listener of [...cell.listeners.values()]) {
    if (
      !listener.callback ||
      cell.listeners.get(listener.callback) !== listener
    )
      continue
    try {
      listener.callback(state)
    } catch (error) {
      report(error)
    }
  }
}

function closeAsset(cell: AssetCell, status: 'cancelled' | 'disposed') {
  const owner = cell.owner
  if (!owner) return
  const terminal: CanvasImageState = Object.freeze({
    status,
    url: cell.url,
    exportReady: false
  })
  cell.terminal = terminal
  cell.owner = null
  try {
    owner.release(cell.consumer!)
    emitAssetState(cell, terminal, owner.report)
  } finally {
    for (const listener of cell.listeners.values()) listener.callback = null
    cell.listeners.clear()
  }
}

function imageAssetFacade(cell: AssetCell): CanvasImageAsset {
  return {
    url: cell.url,
    getState: () => cell.terminal ?? cell.owner!.getState(),
    subscribe(callback) {
      if (!cell.owner) throw new Error('Canvas image asset has been released.')
      const listener = cell.listeners.get(callback) ?? { callback }
      cell.listeners.set(callback, listener)
      return unsubscribeAssetListener(cell.listeners, listener)
    },
    retry() {
      if (!cell.owner) throw new Error('Canvas image asset has been released.')
      cell.owner.retry()
    },
    cancel: () => closeAsset(cell, 'cancelled'),
    dispose: () => closeAsset(cell, 'disposed')
  }
}

function imageAssetConsumer(cell: AssetCell): Consumer {
  return {
    notify(state) {
      const owner = cell.owner
      if (owner) emitAssetState(cell, state, owner.report)
    },
    close: () => closeAsset(cell, 'disposed')
  }
}

function createImageAsset(url: string, owner: AssetOwner) {
  const cell: AssetCell = {
    url,
    owner,
    terminal: null,
    listeners: new Map()
  }
  const consumer = imageAssetConsumer(cell)
  cell.consumer = consumer
  return { consumer, asset: imageAssetFacade(cell) }
}

/** A bounded, reference-owned browser image cache with no engine dependency. */
export function createCanvasImageCache(
  options: CanvasImageCacheOptions = {}
): CanvasImageCache {
  const maxEntries = limit(options.maxEntries ?? 32, 'maxEntries')
  const maxImagePixels = limit(
    options.maxImagePixels ?? 4_000_000,
    'maxImagePixels'
  )
  const maxTotalPixels = limit(
    options.maxTotalPixels ?? 8_000_000,
    'maxTotalPixels'
  )
  const maxEntryPixels = Math.min(maxImagePixels, maxTotalPixels)
  const withoutCors = options.withoutCors === true
  const loadOne = withoutCors ? loadAnyBrowserImage : loadBrowserImage
  const load =
    options.load ??
    (options.rasterize === true
      ? async (url: string, signal: AbortSignal) =>
          rasterize(await loadOne(url, signal), signal, maxEntryPixels)
      : loadOne)
  const entries = new Map<string, Entry>()
  let disposed = false
  let clock = 0
  let pixels = 0

  function report(error: unknown) {
    try {
      options.onObserverError?.(error)
    } catch {
      /* Error observers do not own cleanup. */
    }
  }
  function releaseLoaded(entry: Entry) {
    if (!entry.loaded) return
    const loaded = entry.loaded
    entry.loaded = undefined
    pixels -= loaded.width * loaded.height
    try {
      loaded.dispose?.()
    } catch (error) {
      report(error)
    }
  }
  function discard(entry: Entry) {
    entries.delete(entry.url)
    entry.generation++
    entry.controller.abort()
    releaseLoaded(entry)
  }
  function evictOne(except?: Entry): boolean {
    const candidate = [...entries.values()]
      .filter((entry) => entry !== except && entry.consumers.size === 0)
      .sort((a, b) => a.touched - b.touched)[0]
    if (!candidate) return false
    discard(candidate)
    return true
  }
  function notify(entry: Entry) {
    for (const consumer of [...entry.consumers]) consumer.notify(entry.state)
  }
  function start(entry: Entry) {
    entry.controller.abort()
    entry.controller = new AbortController()
    const generation = ++entry.generation
    const current = () =>
      !disposed &&
      entries.get(entry.url) === entry &&
      entry.generation === generation &&
      !entry.controller.signal.aborted
    const signal = entry.controller.signal
    entry.state = Object.freeze({
      status: 'loading',
      url: entry.url,
      exportReady: false
    })
    notify(entry)
    void Promise.resolve()
      .then(() => (current() ? load(entry.url, signal) : undefined))
      .then((loaded) => {
        if (!loaded) return
        if (!current()) {
          try {
            loaded.dispose?.()
          } catch (error) {
            report(error)
          }
          return
        }
        try {
          const width = loaded.width,
            height = loaded.height
          if (
            !Number.isSafeInteger(width) ||
            !Number.isSafeInteger(height) ||
            width < 1 ||
            height < 1
          )
            throw new RangeError(
              'Image dimensions must be positive safe integers.'
            )
          const imagePixels = width * height
          if (
            !Number.isSafeInteger(imagePixels) ||
            imagePixels > maxImagePixels ||
            imagePixels > maxTotalPixels
          )
            throw new RangeError(
              'Image exceeds the configured decoded pixel limit.'
            )
          const exportReady = loaded.exportReady === true
          if (!exportReady && !withoutCors)
            throw new Error(
              'Image is not approved for origin-clean Canvas export.'
            )
          while (pixels + imagePixels > maxTotalPixels && evictOne(entry)) {
            /* Make room only from unowned resources. */
          }
          if (pixels + imagePixels > maxTotalPixels)
            throw new RangeError(
              'Active image resources exhaust the total pixel budget.'
            )
          entry.loaded = Object.freeze({
            source: loaded.source,
            width,
            height,
            exportReady,
            dispose: loaded.dispose?.bind(loaded)
          })
          pixels += imagePixels
          entry.state = Object.freeze({
            status: 'ready',
            url: entry.url,
            exportReady,
            source: loaded.source,
            width,
            height
          })
        } catch (error) {
          try {
            loaded.dispose?.()
          } catch (cleanupError) {
            report(cleanupError)
          }
          throw error
        }
        notify(entry)
      })
      .catch((error: unknown) => {
        if (!current()) return
        entry.state = Object.freeze({
          status: 'error',
          url: entry.url,
          exportReady: false,
          error: error instanceof Error ? error : new Error(String(error))
        })
        notify(entry)
      })
  }

  return {
    get size() {
      return entries.size
    },
    get retainedPixels() {
      return pixels
    },
    acquire(source) {
      if (disposed) throw new Error('Canvas image cache has been disposed.')
      if (typeof source !== 'string' || !source.trim())
        throw new TypeError('Image URL must be a nonempty string.')
      const url = source.trim()
      let entry = entries.get(url)
      if (!entry) {
        while (entries.size >= maxEntries && evictOne()) {
          /* Enforce retained entry budget. */
        }
        if (entries.size >= maxEntries)
          throw new RangeError(
            'Active image resources exhaust the entry limit.'
          )
        entry = {
          url,
          state: Object.freeze({ status: 'loading', url, exportReady: false }),
          consumers: new Set(),
          controller: new AbortController(),
          generation: 0,
          touched: ++clock
        }
        entries.set(url, entry)
        start(entry)
      }
      entry.touched = ++clock
      const owned = entry
      const handle = createImageAsset(url, {
        getState: () => owned.state,
        report,
        release(consumer) {
          owned.consumers.delete(consumer)
          owned.touched = ++clock
          if (owned.consumers.size === 0 && owned.state.status === 'loading')
            discard(owned)
        },
        retry() {
          if (disposed) throw new Error('Canvas image asset has been released.')
          if (owned.state.status === 'error') start(owned)
        }
      })
      owned.consumers.add(handle.consumer)
      return handle.asset
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const entry of [...entries.values()]) {
        discard(entry)
        for (const consumer of [...entry.consumers]) consumer.close()
      }
    }
  }
}

function limit(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError(`${label} must be a positive safe integer.`)
  return value
}

async function rasterize(
  loaded: LoadedCanvasImage,
  signal: AbortSignal,
  maxPixels: number
): Promise<LoadedCanvasImage> {
  if (signal.aborted) throw new Error('Image load cancelled.')
  if (
    typeof globalThis.createImageBitmap !== 'function' ||
    loaded.width * loaded.height > maxPixels
  )
    return loaded

  let bitmap: ImageBitmap
  try {
    bitmap = await globalThis.createImageBitmap(loaded.source)
  } catch (error) {
    if (signal.aborted) throw error
    // Some browsers cannot convert every image format to an ImageBitmap.
    return loaded
  }
  if (signal.aborted) {
    bitmap.close()
    throw new Error('Image load cancelled.')
  }
  if (bitmap.width !== loaded.width || bitmap.height !== loaded.height) {
    bitmap.close()
    return loaded
  }
  return {
    source: bitmap,
    width: loaded.width,
    height: loaded.height,
    exportReady: loaded.exportReady,
    dispose: () => bitmap.close()
  }
}

/** Prefers an image that an export can have. */
async function loadAnyBrowserImage(
  url: string,
  signal: AbortSignal
): Promise<LoadedCanvasImage> {
  try {
    return await loadBrowserImage(url, signal)
  } catch (error) {
    if (signal.aborted) throw error
    return loadBrowserImage(url, signal, false)
  }
}

/** Anonymous CORS is set before src. Without it, the image is not for exports. */
function loadBrowserImage(
  url: string,
  signal: AbortSignal,
  cors = true
): Promise<LoadedCanvasImage> {
  return new Promise((resolve, reject) => {
    if (typeof globalThis.Image !== 'function') {
      reject(
        new Error(
          'Image loading requires a browser Image constructor or a custom loader.'
        )
      )
      return
    }
    const image = new Image()
    let settled = false
    const cleanup = () => {
      image.onload = null
      image.onerror = null
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      if (settled) return
      settled = true
      cleanup()
      image.removeAttribute('src')
      reject(new Error('Image load cancelled.'))
    }
    image.onload = () => {
      if (settled) return
      settled = true
      cleanup()
      const result = {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        exportReady: cors
      }
      if (!cors) {
        resolve(result)
        return
      }
      try {
        const probe = document.createElement('canvas')
        probe.width = probe.height = 1
        try {
          const context = probe.getContext('2d')
          if (!context) throw new Error('No 2D context to check the image.')
          context.drawImage(image, 0, 0, 1, 1)
          context.getImageData(0, 0, 1, 1)
        } finally {
          probe.width = probe.height = 0
        }
        resolve(result)
      } catch (error) {
        image.removeAttribute('src')
        reject(error)
      }
    }
    image.onerror = () => {
      if (settled) return
      settled = true
      cleanup()
      image.removeAttribute('src')
      reject(
        new Error(
          `Image failed to load ${cors ? 'with anonymous CORS' : 'with and without CORS'}: ${url}`
        )
      )
    }
    if (cors) image.crossOrigin = 'anonymous'
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    else image.src = url
  })
}
