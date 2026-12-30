import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createCanvasImageCache,
  type LoadedCanvasImage
} from '@graphspotlight/renderer'

async function settle() {
  for (let i = 0; i < 8; i++) await Promise.resolve()
}
function deferred() {
  let resolve!: (image: LoadedCanvasImage) => void
  let reject!: (error: Error) => void
  const promise = new Promise<LoadedCanvasImage>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
function resource(width = 10, height = 10) {
  return {
    source: {} as CanvasImageSource,
    width,
    height,
    exportReady: true,
    dispose: vi.fn()
  }
}
afterEach(() => vi.unstubAllGlobals())

describe('bounded reference-owned image cache', () => {
  it('coalesces duplicate listeners and keeps old unsubscribe calls from removing a fresh subscription', async () => {
    const image = resource()
    const cache = createCanvasImageCache({ load: async () => image })
    const asset = cache.acquire('shared')
    const listener = vi.fn()
    const first = asset.subscribe(listener)
    const duplicate = asset.subscribe(listener)
    await settle()
    expect(listener).toHaveBeenCalledOnce()
    first()
    const fresh = asset.subscribe(listener)
    duplicate()
    asset.dispose()
    expect(listener.mock.calls.map(([state]) => state.status)).toEqual([
      'ready',
      'disposed'
    ])
    fresh()
    fresh()
    cache.dispose()
    expect(image.dispose).toHaveBeenCalledOnce()
  })

  it('publishes terminal state reentrantly without delivering stale ready events or releasing a peer', async () => {
    const image = resource()
    const cache = createCanvasImageCache({ load: async () => image })
    const asset = cache.acquire('shared')
    const peer = cache.acquire('shared')
    const first: string[] = []
    const second: string[] = []
    asset.subscribe((state) => {
      first.push(state.status)
      if (state.status === 'ready') asset.dispose()
    })
    const unsubscribe = asset.subscribe((state) => second.push(state.status))
    await settle()
    expect(first).toEqual(['ready', 'disposed'])
    expect(second).toEqual(['disposed'])
    expect(asset.getState()).toEqual({
      status: 'disposed',
      url: 'shared',
      exportReady: false
    })
    expect(peer.getState().status).toBe('ready')
    expect(image.dispose).not.toHaveBeenCalled()
    expect(() => asset.retry()).toThrow('released')
    expect(() => asset.subscribe(() => {})).toThrow('released')
    unsubscribe()
    peer.dispose()
    cache.dispose()
    expect(image.dispose).toHaveBeenCalledOnce()
  })

  it('rejects invalid cache budgets and empty sources without starting loads', () => {
    expect(() => createCanvasImageCache({ maxEntries: 0 })).toThrow(
      'positive safe integer'
    )
    expect(() => createCanvasImageCache({ maxImagePixels: Infinity })).toThrow(
      'positive safe integer'
    )
    expect(() => createCanvasImageCache({ maxTotalPixels: -1 })).toThrow(
      'positive safe integer'
    )
    const cache = createCanvasImageCache()
    expect(() => cache.acquire('   ')).toThrow('nonempty')
    cache.dispose()
  })

  it('cache disposal aborts all active consumers and disposes ignored-abort completions', async () => {
    const pending = deferred()
    let signal: AbortSignal | undefined
    const cache = createCanvasImageCache({
      load: (_url, next) => {
        signal = next
        return pending.promise
      }
    })
    const first = cache.acquire('shared'),
      second = cache.acquire('shared')
    await settle()
    cache.dispose()
    expect(signal?.aborted).toBe(true)
    expect(first.getState().status).toBe('disposed')
    expect(second.getState().status).toBe('disposed')
    const late = resource()
    pending.resolve(late)
    await settle()
    expect(late.dispose).toHaveBeenCalledOnce()
    expect(cache.size).toBe(0)
    expect(cache.retainedPixels).toBe(0)
  })
  it('coalesces shared loads; cancellation releases only its consumer', async () => {
    const pending = deferred()
    const loader = vi.fn(() => pending.promise)
    const cache = createCanvasImageCache({ load: loader })
    const first = cache.acquire(' image.png '),
      second = cache.acquire('image.png')
    const events = vi.fn()
    first.subscribe(events)
    await settle()
    first.cancel()
    expect(first.getState().status).toBe('cancelled')
    expect(loader).toHaveBeenCalledOnce()
    expect(loader.mock.calls[0]).toHaveLength(2)
    const image = resource()
    pending.resolve(image)
    await settle()
    expect(second.getState()).toMatchObject({
      status: 'ready',
      width: 10,
      exportReady: true
    })
    expect(first.getState().status).toBe('cancelled')
    expect(events).toHaveBeenCalledOnce()
    expect(image.dispose).not.toHaveBeenCalled()
    second.dispose()
    expect(cache.retainedPixels).toBe(100)
    cache.dispose()
    expect(cache.retainedPixels).toBe(0)
    expect(image.dispose).toHaveBeenCalledOnce()
  })

  it('aborts the last pending consumer and disposes late completion without resurrecting its URL', async () => {
    const old = deferred(),
      next = deferred()
    const signals: AbortSignal[] = []
    let calls = 0
    const cache = createCanvasImageCache({
      load: (_url, signal) => {
        signals.push(signal)
        return ++calls === 1 ? old.promise : next.promise
      }
    })
    const cancelled = cache.acquire('same')
    await settle()
    cancelled.dispose()
    expect(signals[0].aborted).toBe(true)
    expect(cache.size).toBe(0)
    const replacement = cache.acquire('same')
    await settle()
    const late = resource()
    old.resolve(late)
    await settle()
    expect(late.dispose).toHaveBeenCalledOnce()
    expect(replacement.getState().status).toBe('loading')
    next.resolve(resource())
    await settle()
    expect(replacement.getState().status).toBe('ready')
    cache.dispose()
    expect(replacement.getState().status).toBe('disposed')
    expect(() => replacement.retry()).toThrow('released')
  })

  it('does not call a loader cancelled before its first microtask', async () => {
    const loader = vi.fn(async () => resource())
    const cache = createCanvasImageCache({ load: loader })
    cache.acquire('early').cancel()
    await settle()
    expect(loader).not.toHaveBeenCalled()
    cache.dispose()
  })

  it('enforces entry LRU without evicting active consumers', async () => {
    const resources = new Map<string, ReturnType<typeof resource>>()
    const cache = createCanvasImageCache({
      maxEntries: 2,
      load: async (url) => {
        const image = resource()
        resources.set(url, image)
        return image
      }
    })
    const a = cache.acquire('a'),
      b = cache.acquire('b')
    await settle()
    expect(() => cache.acquire('blocked')).toThrow('entry limit')
    a.dispose()
    b.dispose()
    const touchA = cache.acquire('a')
    touchA.dispose()
    cache.acquire('c')
    await settle()
    expect(resources.get('b')!.dispose).toHaveBeenCalledOnce()
    expect(resources.get('a')!.dispose).not.toHaveBeenCalled()
    expect(cache.size).toBe(2)
    cache.dispose()
  })

  it('enforces decoded pixel budgets and evicts unowned images before rejecting new loads', async () => {
    const images: ReturnType<typeof resource>[] = []
    const cache = createCanvasImageCache({
      maxImagePixels: 100,
      maxTotalPixels: 100,
      load: async () => {
        const image = resource()
        images.push(image)
        return image
      }
    })
    const a = cache.acquire('a')
    await settle()
    const b = cache.acquire('b')
    await settle()
    expect(b.getState()).toMatchObject({
      status: 'error',
      error: expect.objectContaining({
        message: expect.stringContaining('pixel budget')
      })
    })
    expect(images[1].dispose).toHaveBeenCalledOnce()
    expect(cache.retainedPixels).toBe(100)
    a.dispose()
    b.retry()
    await settle()
    expect(b.getState().status).toBe('ready')
    expect(images[0].dispose).toHaveBeenCalledOnce()
    expect(cache.retainedPixels).toBe(100)
    cache.dispose()
  })

  it.each([
    { width: 0, height: 10, exportReady: true },
    { width: Infinity, height: 1, exportReady: true },
    { width: 11, height: 10, exportReady: true },
    { width: 10, height: 10, exportReady: false }
  ])(
    'rejects unsafe or oversized decoded resources and releases them: %o',
    async (fields) => {
      const image = { ...resource(), ...fields }
      const cache = createCanvasImageCache({
        maxImagePixels: 100,
        load: async () => image
      })
      const asset = cache.acquire('invalid')
      await settle()
      expect(asset.getState()).toMatchObject({
        status: 'error',
        exportReady: false
      })
      expect(image.dispose).toHaveBeenCalledOnce()
      expect(cache.retainedPixels).toBe(0)
      cache.dispose()
    }
  )

  it('snapshots admitted dimensions and cleanup methods for exact accounting', async () => {
    const image = resource()
    const cache = createCanvasImageCache({ load: async () => image })
    const asset = cache.acquire('mutable')
    await settle()
    const cleanup = image.dispose
    image.width = 999
    image.dispose = vi.fn()
    expect(asset.getState()).toMatchObject({ width: 10 })
    cache.dispose()
    expect(cache.retainedPixels).toBe(0)
    expect(cleanup).toHaveBeenCalledOnce()
    expect(image.dispose).not.toHaveBeenCalled()
  })

  it('retries failures, isolates observers and releases terminal subscriptions exactly once', async () => {
    let count = 0
    const observed = vi.fn()
    const loader = vi.fn(async () => {
      if (++count === 1) throw new Error('network')
      return resource()
    })
    const cache = createCanvasImageCache({
      load: loader,
      onObserverError: observed
    })
    const asset = cache.acquire('retry')
    asset.subscribe(() => {
      throw new Error('observer')
    })
    const events: string[] = []
    asset.subscribe((state) => events.push(state.status))
    await settle()
    expect(events).toEqual(['error'])
    asset.retry()
    asset.retry()
    await settle()
    expect(loader).toHaveBeenCalledTimes(2)
    expect(events).toEqual(['error', 'loading', 'ready'])
    cache.dispose()
    cache.dispose()
    asset.dispose()
    expect(events).toEqual(['error', 'loading', 'ready', 'disposed'])
    expect(observed).toHaveBeenCalledTimes(4)
    expect(() => cache.acquire('after')).toThrow('disposed')
    expect(() => asset.subscribe(() => {})).toThrow('released')
  })
})

describe('default browser image loader', () => {
  const images: FakeImage[] = []
  class FakeImage {
    crossOrigin: string | null = null
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    naturalWidth = 4
    naturalHeight = 3
    order: string[] = []
    removeAttribute = vi.fn()
    constructor() {
      images.push(this)
    }
    set src(value: string) {
      this.order.push(`${this.crossOrigin}:${value}`)
    }
  }
  function setup(probeError?: Error) {
    images.length = 0
    vi.stubGlobal('Image', FakeImage)
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage() {},
          getImageData() {
            if (probeError) throw probeError
            return {}
          }
        })
      })
    })
  }
  it('shares one decoded bitmap and closes it once on eviction', async () => {
    setup()
    const bitmap = { width: 4, height: 3, close: vi.fn() }
    const decode = vi.fn(async () => bitmap)
    vi.stubGlobal('createImageBitmap', decode)
    const cache = createCanvasImageCache({ rasterize: true, maxEntries: 1 })
    const first = cache.acquire('icon.svg')
    const second = cache.acquire('icon.svg')
    await settle()
    images[0].onload!()
    await settle()

    expect(decode).toHaveBeenCalledOnce()
    expect(decode).toHaveBeenCalledWith(images[0])
    expect(first.getState()).toMatchObject({ status: 'ready', source: bitmap })
    expect(second.getState()).toBe(first.getState())
    expect(cache.retainedPixels).toBe(12)
    first.dispose()
    second.dispose()
    expect(bitmap.close).not.toHaveBeenCalled()
    cache.acquire('other.svg')
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(cache.retainedPixels).toBe(0)
    cache.dispose()
    expect(bitmap.close).toHaveBeenCalledOnce()
  })

  it('closes a bitmap that completes after the last consumer cancels', async () => {
    setup()
    const bitmap = { width: 4, height: 3, close: vi.fn() }
    let finish!: (result: typeof bitmap) => void
    vi.stubGlobal(
      'createImageBitmap',
      () =>
        new Promise((resolve) => {
          finish = resolve
        })
    )
    const cache = createCanvasImageCache({ rasterize: true })
    const asset = cache.acquire('icon.svg')
    await settle()
    images[0].onload!()
    await settle()
    asset.cancel()
    finish(bitmap)
    await settle()

    expect(asset.getState().status).toBe('cancelled')
    expect(bitmap.close).toHaveBeenCalledOnce()
    expect(cache.retainedPixels).toBe(0)
    expect(cache.size).toBe(0)
    cache.dispose()
  })

  it('keeps the native source when the browser declines bitmap conversion', async () => {
    setup()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockRejectedValue(new Error('Unsupported format'))
    )
    const cache = createCanvasImageCache({ rasterize: true })
    const asset = cache.acquire('icon.svg')
    await settle()
    images[0].onload!()
    await settle()

    expect(asset.getState()).toMatchObject({
      status: 'ready',
      source: images[0]
    })
    cache.dispose()
  })

  it('verifies ready pixels and releases cache ownership without mutating a ready image src', async () => {
    setup()
    const cache = createCanvasImageCache()
    const asset = cache.acquire('https://images.test/service.png')
    await settle()
    const image = images[0]
    expect(image.order).toEqual(['anonymous:https://images.test/service.png'])
    image.onload!()
    await settle()
    expect(asset.getState()).toMatchObject({
      status: 'ready',
      width: 4,
      height: 3,
      exportReady: true
    })
    expect(image.onload).toBeNull()
    expect(image.onerror).toBeNull()
    const peer = cache.acquire('https://images.test/service.png')
    expect(images).toHaveLength(1)
    asset.dispose()
    expect(asset.getState().status).toBe('disposed')
    expect(peer.getState().status).toBe('ready')
    expect(cache.retainedPixels).toBe(12)
    expect(image.removeAttribute).not.toHaveBeenCalled()
    cache.dispose()
    expect(peer.getState()).toEqual({
      status: 'disposed',
      url: peer.url,
      exportReady: false
    })
    expect(cache.size).toBe(0)
    expect(cache.retainedPixels).toBe(0)
    expect(image.removeAttribute).not.toHaveBeenCalled()
  })
  it('evicts an idle ready browser source within the existing entry budget without src mutation', async () => {
    setup()
    const cache = createCanvasImageCache({ maxEntries: 1 })
    const first = cache.acquire('first')
    await settle()
    images[0].onload!()
    await settle()
    first.dispose()
    expect(cache.size).toBe(1)
    expect(cache.retainedPixels).toBe(12)
    const next = cache.acquire('next')
    expect(cache.size).toBe(1)
    expect(cache.retainedPixels).toBe(0)
    await settle()
    images[1].onload!()
    await settle()
    expect(next.getState().status).toBe('ready')
    expect(first.getState().status).toBe('disposed')
    expect(images[0].removeAttribute).not.toHaveBeenCalled()
    cache.dispose()
    expect(cache.size).toBe(0)
    expect(cache.retainedPixels).toBe(0)
    expect(images[1].removeAttribute).not.toHaveBeenCalled()
  })
  it('treats a tainted probe as an error and releases the image source', async () => {
    setup(new Error('SecurityError'))
    const cache = createCanvasImageCache()
    const asset = cache.acquire('tainted')
    await settle()
    images[0].onload!()
    await settle()
    expect(asset.getState()).toMatchObject({
      status: 'error',
      exportReady: false
    })
    expect(images[0].removeAttribute).toHaveBeenCalledWith('src')
    expect(images[0].removeAttribute).toHaveBeenCalledOnce()
    expect(images[0].onload).toBeNull()
    expect(images[0].onerror).toBeNull()
    cache.dispose()
  })
  it('clears event handlers on pending cancellation and rejects load failures without no-CORS retry', async () => {
    setup()
    const cache = createCanvasImageCache()
    const cancelled = cache.acquire('cancel')
    await settle()
    const lateOnload = images[0].onload!
    cancelled.cancel()
    expect(images[0].onload).toBeNull()
    expect(images[0].onerror).toBeNull()
    expect(images[0].removeAttribute).toHaveBeenCalledOnce()
    expect(images[0].removeAttribute).toHaveBeenCalledWith('src')
    lateOnload()
    await settle()
    expect(cancelled.getState().status).toBe('cancelled')
    const failed = cache.acquire('failure')
    await settle()
    images[1].onerror!()
    await settle()
    expect(failed.getState()).toMatchObject({ status: 'error' })
    expect(images[1].order).toHaveLength(1)
    expect(images[1].removeAttribute).toHaveBeenCalledOnce()
    expect(images[1].removeAttribute).toHaveBeenCalledWith('src')
    expect(images[1].onload).toBeNull()
    expect(images[1].onerror).toBeNull()
    cache.dispose()
  })

  it('retries without CORS when asked to and marks the image as not for exports', async () => {
    setup()
    const cache = createCanvasImageCache({ withoutCors: true })
    const asset = cache.acquire('https://images.test/closed.png')
    await settle()
    images[0].onerror!()
    await settle()
    expect(images).toHaveLength(2)
    expect(images[1].order).toEqual([
      expect.not.stringContaining('anonymous') as string
    ])
    images[1].onload!()
    await settle()
    expect(asset.getState()).toMatchObject({
      status: 'ready',
      exportReady: false
    })
    const open = cache.acquire('https://images.test/open.png')
    await settle()
    images[2].onload!()
    await settle()
    expect(open.getState()).toMatchObject({ exportReady: true })
    expect(images).toHaveLength(3)
    cache.dispose()
  })
})
