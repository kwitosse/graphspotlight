import { expect, test } from '@playwright/test'

import { bundle } from './bundle'
import type { Color } from './recording-page'

let script: string
test.beforeAll(async () => {
  script = await bundle('recording-page.ts')
})
test.beforeEach(async ({ page }) => {
  await page.setContent('<!doctype html><title>Recording</title>')
  await page.addScriptTag({ content: script })
})

const PAPER = [255, 247, 224]
const RED = [255, 0, 0]
/** Videos keep colors only roughly. */
function expectColor(actual: Color, expected: Color) {
  for (const [index, value] of expected.entries())
    expect(
      Math.abs(actual[index] - value),
      `${actual.join()} instead of ${expected.join()}`
    ).toBeLessThan(30)
}

for (const kind of ['canvas', 'webgl'] as const)
  test(`records movements with ${kind} for a set time`, async ({ page }) => {
    const film = await page.evaluate(
      (kind) => window.recordings.camera(kind),
      kind
    )
    expect(film.backend).toBe(kind)
    expect([film.width, film.height]).toEqual([400, 300])
    expect(film.durationMs).toBeGreaterThanOrEqual(1600)
    // Players know the length, so people can jump.
    expect(Math.abs(film.length * 1000 - film.durationMs)).toBeLessThan(300)
    const [before, after] = film.colors
    expectColor(before[0], RED)
    expectColor(before[1], PAPER)
    expectColor(before[2], PAPER)
    expectColor(after[0], PAPER)
    expectColor(after[1], RED)
  })

test('records the edges below cards while the camera moves', async ({
  page
}) => {
  const film = await page.evaluate(() => window.recordings.cards())
  const [before, after] = film.colors
  expectColor(before[0], RED)
  expectColor(before[1], PAPER)
  expectColor(after[0], PAPER)
  expectColor(after[1], RED)
})

test('stops on request, with the grid and the color of the page', async ({
  page
}) => {
  // As in browsers that cannot record MP4.
  await page.evaluate(() => {
    MediaRecorder.isTypeSupported = (type) => type.includes('webm')
  })
  const film = await page.evaluate(() => window.recordings.stopped())
  expect(film.type).toBe('video/webm')
  expectColor(film.colors[0][0], [0, 0, 255])
  expectColor(film.colors[0][1], [0, 51, 0])
})

for (const selectSpan of [false, true])
  test(`records one run of a timeline${selectSpan ? ' with a range' : ''}`, async ({
    page
  }) => {
    const film = await page.evaluate(
      (selectSpan) => window.recordings.timeline(selectSpan),
      selectSpan
    )
    expect(film.playing).toBe(false)
    expect(film.durationMs).toBeGreaterThan(1700)
    expect(film.durationMs).toBeLessThan(4000)
    const [first, last] = film.colors
    expectColor(first[0], RED)
    expectColor(first[1], PAPER)
    expectColor(last[0], RED)
    expectColor(last[1], RED)
  })

test('gives a short video when it stops at once', async ({ page }) => {
  const film = await page.evaluate(() => window.recordings.atOnce())
  expectColor(film.colors[0][0], RED)
})

for (const after of [120, 500])
  test(`keeps what it has when the graph goes away after ${after} ms`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const film = await page.evaluate(
      (after) => window.recordings.destroyed(after),
      after
    )
    expectColor(film.colors[0][0], RED)
    expect(errors).toEqual([])
  })

test('says why it cannot record images of other websites', async ({ page }) => {
  await page.route('http://other.test/picture.png', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      )
    })
  )
  expect(await page.evaluate(() => window.recordings.foreignImage())).toContain(
    'another website'
  )
})
