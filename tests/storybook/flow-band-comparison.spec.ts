import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from '../e2e/support/clipboard.js'

const id = 'flow-band-comparison--compare-flow-widths'
const path = '/storybook/iframe.html?id=' + id + '&viewMode=story'
const title = 'Compare Waterpipe and flow bands'

async function download(page: Page, view: string, kind: 'SVG' | 'PNG') {
  const ready = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Download ' + view + ' ' + kind })
    .click()
  const file = await ready
  expect(file.suggestedFilename()).toBe(
    (view === 'Waterpipe' ? 'waterpipe' : 'flow-bands') +
      '.' +
      kind.toLowerCase()
  )
  return readFile(await file.path())
}

async function svgGeometry(page: Page, svg: Buffer) {
  return page.evaluate((source) => {
    const xml = new DOMParser().parseFromString(source, 'image/svg+xml')
    if (xml.querySelector('parsererror')) throw new Error('Invalid SVG')
    const bounds = xml.documentElement
      .getAttribute('viewBox')!
      .split(' ')
      .map(Number)
    const [width, height] = bounds.slice(2)
    const zoom = Math.min(width / 510, height / 220)
    const band = (color: string) =>
      Array.from(xml.querySelectorAll('path[fill="' + color + '"]'), (path) => {
        const values = path
          .getAttribute('d')!
          .match(/-?[0-9.]+(?:e[+-]?\d+)?/gi)!
          .map(Number)
        return {
          width: Math.round(Math.abs(values[15] - values[1]) / zoom),
          span: Math.round((values[6] - values[0]) / zoom)
        }
      })
    const pipe = (color: string) =>
      Array.from(xml.querySelectorAll('[stroke="' + color + '"]'), (edge) =>
        Number(edge.getAttribute('stroke-width'))
      )
    return {
      bands: band('#146d70'),
      selectedBands: band('#943918'),
      pipes: pipe('#146d70'),
      selectedPipes: pipe('#943918')
    }
  }, svg.toString())
}

async function selectedPixels(page: Page, png: Buffer) {
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (
        pixels[i] === 148 &&
        pixels[i + 1] === 57 &&
        pixels[i + 2] === 24 &&
        pixels[i + 3] === 255
      )
        count += 1
    }
    return count
  }, png.toString('base64'))
}

async function pick(view: Locator, worldX: number, worldY: number) {
  const box = (await view.boundingBox())!
  const zoom = Math.min(box.width / 510, box.height / 220)
  await view.click({
    position: {
      x: box.width / 2 + (worldX - 255) * zoom,
      y: box.height / 2 + (worldY - 110) * zoom
    }
  })
}

test('flow-band-comparison is discoverable with the exact title and copies the public recipe', async ({
  context,
  page,
  browserName
}) => {
  await page.goto('/docs/guides/flow-band-comparison.html')
  await page.getByRole('link', { name: title, exact: true }).click()
  const frame = page.frameLocator('#storybook-preview-iframe')
  await expect(
    frame.getByRole('heading', { level: 1, name: title, exact: true })
  ).toBeVisible()
  await page.goto(
    '/storybook/iframe.html?id=start--find-a-feature&viewMode=story'
  )
  await page
    .getByRole('searchbox', { name: 'Search examples by task or feature' })
    .fill('flow bands')
  await expect(
    page.getByRole('link', { name: title, exact: true })
  ).toHaveAttribute('href', './?path=/story/' + id)

  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto(path)
  await page.getByText('Copyable example', { exact: true }).click()
  await page.getByRole('button', { name: 'Copy code' }).click()
  await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
  expect(await readClipboard(page, browserName)).toBe(
    await readFile(
      'apps/storybook/src/recipes/flow-band-comparison.tsx',
      'utf8'
    )
  )
})

test('flow-band-comparison measures both projections and selects original IDs in Canvas and both exports', async ({
  page
}) => {
  await page.goto(path)
  await expect(
    page.getByRole('heading', { level: 1, name: title, exact: true })
  ).toBeVisible()
  const bandView = page.getByRole('img', {
    name: 'Flow bands view of the flows listed below'
  })
  const pipeView = page.getByRole('img', {
    name: 'Waterpipe view of the flows listed below'
  })
  await expect(bandView.locator('canvas').first()).toBeVisible()
  await expect(pipeView.locator('canvas').first()).toBeVisible()
  const baseline = await svgGeometry(
    page,
    await download(page, 'Flow bands', 'SVG')
  )
  expect(baseline.bands.map(({ width }) => width)).toEqual([45, 27, 54, 18])
  expect(baseline.bands.map(({ span }) => span)).toEqual([164, 164, 164, 164])
  expect(baseline.selectedBands).toEqual([])
  const pipe = await svgGeometry(page, await download(page, 'Waterpipe', 'SVG'))
  expect(pipe.pipes).toHaveLength(4)
  expect(pipe.pipes[0]).toBeCloseTo(pipe.pipes[1], 5)
  expect(pipe.selectedPipes).toEqual([])
  expect(
    await selectedPixels(page, await download(page, 'Flow bands', 'PNG'))
  ).toBe(0)
  expect(
    await selectedPixels(page, await download(page, 'Waterpipe', 'PNG'))
  ).toBe(0)

  await pick(bandView, 165, 92)
  await expect(
    page.getByRole('status').filter({ hasText: 'Supply to Mixer' })
  ).toContainText('5 of 10 L/min · 50%')
  await expect(
    page.getByRole('button', { name: 'Supply to Mixer' })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    (await svgGeometry(page, await download(page, 'Flow bands', 'SVG')))
      .selectedBands
  ).toEqual([{ width: 45, span: 164 }])
  expect(
    (await svgGeometry(page, await download(page, 'Waterpipe', 'SVG')))
      .selectedPipes
  ).toEqual([pipe.pipes[0]])
  expect(
    await selectedPixels(page, await download(page, 'Flow bands', 'PNG'))
  ).toBeGreaterThan(100)
  expect(
    await selectedPixels(page, await download(page, 'Waterpipe', 'PNG'))
  ).toBeGreaterThan(100)

  await pick(pipeView, 165, 126)
  await expect(
    page.getByRole('status').filter({ hasText: 'Reuse to Mixer' })
  ).toContainText('3 of 6 L/min · 50%')
  expect(
    (await svgGeometry(page, await download(page, 'Flow bands', 'SVG')))
      .selectedBands
  ).toEqual([{ width: 27, span: 164 }])
  await expect(
    page.getByRole('button', { name: 'Supply to Mixer' })
  ).toHaveAttribute('aria-pressed', 'false')
})

test('flow-band-comparison exposes zero and clears selection with native keys in a narrow view', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto(path)
  const table = page.getByRole('table', {
    name: 'Original flows and capacities in L/min'
  })
  const zero = table.getByRole('button', { name: 'Mixer to Bypass' })
  await zero.focus()
  await expect(zero).toBeFocused()
  await page.keyboard.press('Space')
  await expect(zero).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('status').filter({ hasText: 'Mixer to Bypass' })
  ).toContainText('0 of 2 L/min · 0%')
  const svg = await svgGeometry(page, await download(page, 'Flow bands', 'SVG'))
  expect(svg.bands.map(({ width }) => width)).toEqual([45, 27, 54, 18])
  expect(svg.selectedBands).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  )
  await zero.focus()
  await page.keyboard.press('Enter')
  await expect(zero).toHaveAttribute('aria-pressed', 'false')
})
