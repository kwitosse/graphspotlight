import { describe, expect, it } from 'vitest'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  type CanvasImageCacheOptions
} from '@graphspotlight/renderer'
import { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'

describe('images that a page may show but not read', () => {
  const stateWith = async (options: CanvasImageCacheOptions) => {
    const cache = createCanvasImageCache({
      ...options,
      load: () =>
        Promise.resolve({
          source: {} as CanvasImageSource,
          width: 10,
          height: 10,
          exportReady: false
        })
    })
    const asset = cache.acquire('https://photos.example/anna.png')
    while (asset.getState().status === 'loading') await Promise.resolve()
    const { status, exportReady } = asset.getState()
    cache.dispose()
    return { status, exportReady }
  }

  it('are an error unless the cache allows them', async () => {
    expect(await stateWith({})).toEqual({ status: 'error', exportReady: false })
    expect(await stateWith({ withoutCors: true })).toEqual({
      status: 'ready',
      exportReady: false
    })
  })

  it('are one option on both renderers', () => {
    for (const renderer of [
      new CanvasGraphRenderer({ imagesWithoutCors: true }),
      new WebGLGraphRenderer({ imagesWithoutCors: true })
    ])
      renderer.destroy()
  })
})
