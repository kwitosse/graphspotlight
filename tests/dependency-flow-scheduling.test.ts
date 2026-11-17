import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitForAnimationFrame } from '../examples/shared/abortable-frame.js'

afterEach(() => vi.unstubAllGlobals())
describe('dependency journey frame ownership', () => {
  it('cancels and settles a suspended frame on abort, ignoring a late callback', async () => {
    let callback!: FrameRequestCallback
    const cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
      callback = frame
      return 7
    })
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const controller = new AbortController()
    const pending = waitForAnimationFrame(controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(cancel).toHaveBeenCalledOnce()
    expect(cancel).toHaveBeenCalledWith(7)
    expect(() => callback(100)).not.toThrow()
  })
  it('never allocates for an already cancelled request and releases success ownership', async () => {
    let callback!: FrameRequestCallback
    const request = vi.fn((frame: FrameRequestCallback) => {
        callback = frame
        return 8
      }),
      cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', request)
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const aborted = new AbortController()
    aborted.abort()
    await expect(waitForAnimationFrame(aborted.signal)).rejects.toMatchObject({
      name: 'AbortError'
    })
    expect(request).not.toHaveBeenCalled()
    const active = new AbortController(),
      pending = waitForAnimationFrame(active.signal)
    callback(50)
    await pending
    active.abort()
    expect(cancel).not.toHaveBeenCalled()
  })
  it('preserves scheduler errors and removes its abort listener', async () => {
    const error = new Error('frame scheduling failed'),
      cancel = vi.fn()
    vi.stubGlobal('requestAnimationFrame', () => {
      throw error
    })
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const controller = new AbortController()
    await expect(waitForAnimationFrame(controller.signal)).rejects.toBe(error)
    controller.abort()
    expect(cancel).not.toHaveBeenCalled()
  })
})
