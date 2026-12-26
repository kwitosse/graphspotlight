import { readFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import { settledPixels } from '../e2e/support/canvas.js'

const story =
  '/storybook/iframe.html?id=node-microcharts--compare-workloads&viewMode=story'

async function findGatewayMark(canvas: Locator) {
  return canvas.evaluate((surface: HTMLCanvasElement) => {
    const { width, height } = surface
    const pixels = surface
      .getContext('2d')!
      .getImageData(0, 0, width, height / 3).data
    let first = -1
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (
        pixels[i] !== 7 ||
        pixels[i + 1] !== 89 ||
        pixels[i + 2] !== 133 ||
        pixels[i + 3] !== 255
      )
        continue
      if (first === -1) first = i / 4
      count++
    }
    return {
      count,
      x: (((first % width) + 0.5) / width) * surface.clientWidth,
      y: ((Math.floor(first / width) + 0.5) / height) * surface.clientHeight
    }
  })
}

test('node-microcharts picks visible ring and bar marks across zoom and exports both modes', async ({
  page
}) => {
  await page.goto(story)
  const canvas = page
    .getByRole('region', { name: 'Service workload graph' })
    .locator('canvas')
  const service = page.getByLabel('Read a service')
  await expect(
    page.getByRole('table', { name: 'Gateway workload counts' })
  ).toBeVisible()

  for (const mode of ['ring', 'bars']) {
    await page.getByLabel('Chart', { exact: true }).selectOption(mode)
    await page.getByRole('button', { name: 'Zoom 1×', exact: true }).click()
    await expect
      .poll(async () => (await findGatewayMark(canvas)).count)
      .toBeGreaterThan(20)
    // The canvas can still show the zoom of the previous chart.
    await settledPixels(canvas)
    const before = await findGatewayMark(canvas)
    await page.getByRole('button', { name: 'Zoom 1.25×' }).click()
    await expect
      .poll(async () => (await findGatewayMark(canvas)).count)
      .toBeGreaterThan(before.count)
    await settledPixels(canvas)
    const zoomed = await findGatewayMark(canvas)
    await service.selectOption('worker')
    await canvas.scrollIntoViewIfNeeded()
    const box = (await canvas.boundingBox())!
    await page.mouse.click(box.x + zoomed.x, box.y + zoomed.y)
    await expect(service).toHaveValue('gateway')

    const [png] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download PNG' }).click()
    ])
    expect(png.suggestedFilename()).toBe('service-workloads.png')
    const bytes = await readFile((await png.path())!)
    expect(
      await page.evaluate(async (base64) => {
        const image = await createImageBitmap(
          await (await fetch('data:image/png;base64,' + base64)).blob()
        )
        const canvas = new OffscreenCanvas(image.width, image.height)
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        const data = context.getImageData(0, 0, image.width, image.height).data
        return data.some(
          (pixel, index) =>
            index % 4 === 0 &&
            pixel === 7 &&
            data[index + 1] === 89 &&
            data[index + 2] === 133 &&
            data[index + 3] === 255
        )
      }, bytes.toString('base64'))
    ).toBe(true)

    const [svg] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download SVG' }).click()
    ])
    expect(svg.suggestedFilename()).toBe('service-workloads.svg')
    const markup = await readFile((await svg.path())!, 'utf-8')
    const tag =
      mode === 'ring' ? 'path[stroke="#075985"]' : 'rect[fill="#075985"]'
    expect(
      await page.evaluate(
        ([markup, tag]) => {
          const doc = new DOMParser().parseFromString(markup, 'image/svg+xml')
          return [
            doc.querySelectorAll(tag).length,
            doc.querySelectorAll('parsererror, image').length
          ]
        },
        [markup, tag]
      )
    ).toEqual([2, 0])
  }

  await page.getByRole('button', { name: 'Compare drawing cost' }).click()
  const timing = page.getByRole('table', { name: 'Local chart timing' })
  await expect(timing.getByRole('row')).toHaveCount(3)
  for (const value of await timing.locator('tbody td').allTextContents())
    expect(Number(value)).toBeGreaterThanOrEqual(0)
})

test('narrow touch viewport exposes zero, missing and grouped values by keyboard', async ({
  browser,
  browserName,
  baseURL
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 780 },
    deviceScaleFactor: 2,
    hasTouch: true,
    // Firefox has no mobile mode.
    isMobile: browserName !== 'firefox'
  })
  try {
    await page.goto(story)
    const service = page.getByLabel('Read a service')
    await service.focus()
    await page.keyboard.press('ArrowDown')
    await expect(
      page.getByRole('table', { name: 'Idle workload counts' })
    ).toBeVisible()
    await expect(
      page.getByText('Idle. Zero total. Shares are unavailable.')
    ).toBeVisible()
    await page.keyboard.press('ArrowDown')
    const partial = page.getByRole('table', { name: 'Partial workload counts' })
    await expect(
      partial.getByRole('row', { name: 'Batch Missing Unavailable' })
    ).toBeVisible()
    await page.keyboard.press('ArrowDown')
    const worker = page.getByRole('table', { name: 'Worker workload counts' })
    await expect(worker.getByRole('row')).toHaveCount(13)
    await expect(
      worker.getByRole('rowheader', { name: 'Retry', exact: true })
    ).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320)
  } finally {
    await page.close()
  }
})
