import { describe, expect, test } from 'vitest'
import { createRequestQueue } from '../scripts/public-requests.mjs'

describe('public resource request queue', () => {
  test('holds the slot through the whole operation and visits every request', async () => {
    const request = createRequestQueue(2)
    const started: number[] = []
    const release: Array<() => void> = []
    const completed: number[] = []
    let active = 0
    let peak = 0
    const jobs = [0, 1, 2, 3].map((id) =>
      request(async () => {
        started.push(id)
        peak = Math.max(peak, ++active)
        await new Promise<void>((resolve) => release.push(resolve))
        active--
        completed.push(id)
        return id
      })
    )
    await Promise.resolve()
    expect(started).toEqual([0, 1])
    release[0]()
    release[1]()
    await jobs[0]
    await jobs[1]
    await Promise.resolve()
    expect(started).toEqual([0, 1, 2, 3])
    release[2]()
    release[3]()
    expect(await Promise.all(jobs)).toEqual([0, 1, 2, 3])
    expect(completed.sort()).toEqual([0, 1, 2, 3])
    expect(peak).toBe(2)
  })

  test('propagates failure and still releases the slot for later work', async () => {
    const request = createRequestQueue(1)
    const failure = new Error('actual HTTP or body failure')
    const first = request(async () => {
      throw failure
    })
    const second = request(async () => 'next resource')
    const results = await Promise.allSettled([first, second])
    expect(results).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'fulfilled', value: 'next resource' }
    ])
  })
})
