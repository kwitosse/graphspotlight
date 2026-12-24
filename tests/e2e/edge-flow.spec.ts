import { expect, test } from '@playwright/test'

test.use({ deviceScaleFactor: 2 })

test('activity dots really move, pause without extra frames and export one frozen phase', async ({
  page
}) => {
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const status = page.locator('#flow-status')
  // A slow browser draws the last starting frame late. After that, a paused
  // flow must not draw again.
  const drawn = async () => Number(await status.getAttribute('data-frames'))
  await expect
    .poll(async () => {
      const before = await drawn()
      await page.waitForTimeout(300)
      return before > 0 && (await drawn()) === before
    })
    .toBe(true)
  const initial = await drawn()
  await page.waitForTimeout(200)
  expect(await drawn()).toBe(initial)
  await expect(status).toHaveAttribute('data-demand', 'false')
  const version = await status.getAttribute('data-source-version')
  await page
    .getByRole('button', { name: 'Animate active relationships', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-demand', 'true')
  const probe = await page
    .locator('#graph canvas')
    .evaluate((element: HTMLCanvasElement) => {
      const report = document.querySelector<HTMLOutputElement>('#flow-status')!
      const dots = JSON.parse(report.dataset.dots!) as {
        x: number
        y: number
      }[]
      const dot = dots[1] ?? dots[0]
      if (!dot)
        throw new Error('Expected real live dots before movement probe.')
      const ratio = element.width / element.getBoundingClientRect().width
      const red = element
        .getContext('2d')!
        .getImageData(
          Math.round(dot.x * ratio),
          Math.round(dot.y * ratio),
          1,
          1
        ).data[0]
      return {
        dot,
        red,
        phase: Number(report.dataset.phase),
        frames: Number(report.dataset.frames)
      }
    })
  expect(probe.red).toBeGreaterThan(230)
  await page.waitForTimeout(200)
  expect(Number(await status.getAttribute('data-phase'))).not.toBe(probe.phase)
  expect(Number(await status.getAttribute('data-frames'))).toBeGreaterThan(
    probe.frames + 1
  )
  const movedRed = await page
    .locator('#graph canvas')
    .evaluate((element: HTMLCanvasElement, point) => {
      const ratio = element.width / element.getBoundingClientRect().width
      return element
        .getContext('2d')!
        .getImageData(
          Math.round(point.x * ratio),
          Math.round(point.y * ratio),
          1,
          1
        ).data[0]
    }, probe.dot)
  expect(movedRed).toBeLessThan(180)
  await page
    .getByRole('button', { name: 'Pause relationship flow', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-demand', 'false')
  await expect(status).toContainText('app-paused')
  const phase = await status.getAttribute('data-phase'),
    frames = await status.getAttribute('data-frames')
  await page.waitForTimeout(150)
  await expect(status).toHaveAttribute('data-phase', phase!)
  await expect(status).toHaveAttribute('data-frames', frames!)
  for (const name of ['Export whole graph 3×', 'Export standalone SVG']) {
    await page.getByRole('button', { name, exact: true }).click()
    const metadata = JSON.parse(
      (await page.locator('#export-status').getAttribute('data-metadata'))!
    )
    expect(metadata.edgeFlow.phase).toBe(Number(phase))
    expect(metadata.edgeFlow.eligibleEdgeIds.length).toBeGreaterThan(0)
    if (name.includes('SVG'))
      expect(
        await page.locator('#export-status').getAttribute('data-svg')
      ).not.toMatch(/<animate|<script|NaN|Infinity/)
  }
  await expect(status).toHaveAttribute('data-phase', phase!)
  await expect(status).toHaveAttribute('data-source-version', version!)
  await page
    .getByRole('button', { name: 'Pause relationship flow', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-demand', 'true')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(status).toContainText('reduced-motion')
  await expect(status).toHaveAttribute('data-demand', 'false')
  const reduced = await status.getAttribute('data-phase')
  await page.waitForTimeout(150)
  await expect(status).toHaveAttribute('data-phase', reduced!)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(status).toHaveAttribute('data-demand', 'true')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      value: true
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(status).toContainText('hidden')
  await expect(status).toHaveAttribute('data-demand', 'false')
  await page.evaluate(() => {
    delete (document as unknown as { hidden?: boolean }).hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(status).toHaveAttribute('data-demand', 'true')
  await page
    .getByRole('button', { name: 'Animate active relationships', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-demand', 'false')
})
