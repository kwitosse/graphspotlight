import { expect, test } from '@playwright/test'

import { settledPixels } from './support/canvas.js'

test.use({ deviceScaleFactor: 2 })
test('native color states paint intermediate pixels, export one sample and finish without a timer', async ({
  page
}) => {
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const status = page.locator('#style-status'),
    version = await status.getAttribute('data-version')
  await page
    .getByRole('button', { name: 'Enable color transitions', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Change relationship colors', exact: true })
    .click()
  await page.waitForFunction(() => {
    const report = JSON.parse(
      document.querySelector<HTMLElement>('#style-status')!.dataset.report!
    )
    return report?.paints.some(
      (paint: { progress: number }) =>
        paint.progress > 0.15 && paint.progress < 0.8
    )
  })
  const pixels = await page
    .locator('#graph canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const report = JSON.parse(
        document.querySelector<HTMLElement>('#style-status')!.dataset.report!
      )
      const paint = report.paints.find(
        (entry: { kind: string; key: string }) =>
          entry.kind === 'node' && entry.key === 'render'
      )
      if (!paint) throw new Error('Expected native render-node transition.')
      const rgb = paint.current.match(/\d+/g).map(Number),
        data = canvas
          .getContext('2d')!
          .getImageData(0, 0, canvas.width, canvas.height).data
      let matching = 0
      for (let index = 0; index < data.length; index += 4)
        if (
          rgb.every(
            (value: number, channel: number) => data[index + channel] === value
          ) &&
          data[index + 3] === 255
        )
          matching++
      return { matching, progress: paint.progress }
    })
  expect(pixels.matching).toBeGreaterThan(100)
  expect(pixels.progress).toBeGreaterThan(0)
  await page
    .getByRole('button', { name: 'Export standalone SVG', exact: true })
    .click()
  const exported = await page.locator('#export-status').evaluate((element) => ({
    metadata: JSON.parse((element as HTMLElement).dataset.metadata!),
    svg: (element as HTMLElement).dataset.svg!
  }))
  expect(exported.metadata.styleTransitions.paints.length).toBeGreaterThan(0)
  for (const paint of exported.metadata.styleTransitions.paints)
    expect(exported.svg).toContain(paint.current)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(status).toHaveAttribute('data-demand', 'false')
  // The media change can still paint once after the status says it is done.
  await settledPixels(page.locator('#graph canvas'))
  const frames = await status.getAttribute('data-frames')
  await page.waitForTimeout(100)
  await expect(status).toHaveAttribute('data-frames', frames!)
  await expect(status).toHaveAttribute('data-version', version!)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(status).toHaveAttribute('data-demand', 'false')
  await page
    .getByRole('button', { name: 'Change relationship colors', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-demand', 'true')
  await page
    .getByRole('button', { name: 'Finish color transitions', exact: true })
    .click()
  await expect(status).toHaveAttribute('data-demand', 'false')
})
