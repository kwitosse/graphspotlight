/* global document, Image */
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const [url, out] = process.argv.slice(2)
if (!url || !out)
  throw new Error('Provide the example URL and a new output directory.')
await mkdir(out)
const browser = await chromium.launch()
const records = []
let revision
try {
  for (const dpr of [1, 1.25, 1.5, 2]) {
    const ratio = { 1: 1.25, 1.25: 1.5, 1.5: 2, 2: 1 }[dpr]
    const context = await browser.newContext({ deviceScaleFactor: dpr })
    try {
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(url)
      await page
        .getByText('Ready. Glyph coverage depends on the local fonts.')
        .waitFor()
      const live = () =>
        page.locator('#graph canvas').evaluate((canvas) => ({
          bitmap: canvas.toDataURL(),
          width: canvas.width,
          height: canvas.height,
          cssWidth: canvas.clientWidth
        }))
      const reopen = await context.newPage()
      for (const [scope, background, zoom] of [
        ['graph', 'Light', '1'],
        ['viewport', 'Dark', '1.25'],
        ['selection', 'Transparent', '0.75']
      ]) {
        await page.getByLabel('Scope').selectOption(scope)
        await page.getByLabel('Background').selectOption(background)
        await page.getByLabel('View zoom').selectOption(zoom)
        const before = await live()
        assert.equal(before.width, Math.round(before.cssWidth * dpr))
        for (const format of ['PNG', 'SVG']) {
          await page.getByLabel('Format').selectOption(format)
          if (format === 'PNG')
            await page.getByLabel('PNG resolution').selectOption(String(ratio))
          await page.getByRole('button', { name: 'Prepare file' }).click()
          const status = await page.locator('output').textContent()
          const size = status.match(/ · (\d+) × (\d+) · /)
          assert.ok(size, status)
          const [width, height] = size.slice(1).map(Number)
          const link = page.getByRole('link', { name: 'Download file' })
          const href = await link.getAttribute('href')
          const name = `${scope}-${background.toLowerCase()}-${dpr}.${format.toLowerCase()}`
          const download = page.waitForEvent('download')
          await link.click()
          const file = path.resolve(out, name)
          await (await download).saveAs(file)
          await reopen.goto(pathToFileURL(file).href)
          if (format === 'PNG') {
            const [naturalWidth, naturalHeight, alpha] = await reopen.evaluate(
              async (src) => {
                const image = new Image()
                image.src = src
                await image.decode()
                const canvas = document.createElement('canvas')
                canvas.width = image.width
                canvas.height = image.height
                const context = canvas.getContext('2d')
                context.drawImage(image, 0, 0)
                return [
                  image.width,
                  image.height,
                  context.getImageData(0, 0, 1, 1).data[3]
                ]
              },
              href
            )
            assert.equal(naturalWidth, width)
            assert.equal(naturalHeight, height)
            assert.equal(alpha, background === 'Transparent' ? 0 : 255)
          } else {
            assert.equal(await reopen.locator('parsererror').count(), 0)
            assert.equal(
              await reopen.locator('svg').first().getAttribute('viewBox'),
              `0 0 ${width} ${height}`
            )
            assert.ok(await reopen.locator('[stroke-dasharray]').count())
            assert.ok((await reopen.locator('polygon').count()) >= 3)
            const labels = await reopen.locator('tspan').allTextContents()
            assert.ok(labels.includes('日本語  Cafe\u0301'))
            assert.ok(labels.includes('مراجعة  2026'))
            assert.equal(labels.includes('Publish'), scope !== 'selection')
          }
          assert.deepEqual(await live(), before)
          records.push({
            name,
            scope,
            background,
            zoom: Number(zoom),
            dpr,
            pixelRatio: format === 'PNG' ? ratio : null,
            width,
            height
          })
        }
      }
      assert.deepEqual(errors, [])
    } finally {
      await context.close()
    }
  }
  revision = browser.version()
} finally {
  await browser.close()
}
await writeFile(
  path.join(out, 'reopen-report.json'),
  JSON.stringify({ chromium: revision, records }, null, 2) + '\n'
)
process.stdout.write(
  `Reopened ${records.length} exports in Chromium ${revision}.\n`
)
