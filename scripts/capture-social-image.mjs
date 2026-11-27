/**
 * Regenerates the shared social image from the real workspace explorer through
 * the same export action visitors use ("Export image with legend", social card
 * size). No screenshot, mock-up or hand-edited frame: the graph pixels are the
 * renderer's detached `exportImage()` of the unmodified workspace dataset.
 *
 * Usage: pnpm site:build, serve dist/site locally, then
 *   node scripts/capture-social-image.mjs http://127.0.0.1:4173
 * Writes scripts/site-social-dependency-explorer.png and a provenance receipt.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import console from 'node:console'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const baseURL = process.argv[2]
if (!baseURL || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/.test(baseURL))
  throw new Error(
    'Pass the local site origin serving dist/site, e.g. http://127.0.0.1:4173'
  )
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const revision = git('rev-parse', 'HEAD')
if (git('status', '--porcelain', '--', 'examples', 'packages'))
  throw new Error('Commit example and package changes before capturing.')
const served = (
  await (await globalThis.fetch(new URL('/revision.txt', baseURL))).text()
).trim()
if (served !== revision)
  throw new Error(`Served site ${served} differs from source HEAD ${revision}`)
const dataset = JSON.parse(
  await readFile(
    new URL(
      '../examples/react/explorer/src/workspace-dependencies.json',
      import.meta.url
    ),
    'utf8'
  )
)

const browser = await chromium.launch()
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    reducedMotion: 'reduce',
    acceptDownloads: true
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(new URL('/react/explorer/?dataset=workspace', baseURL).href)
  await page
    .getByRole('button', { name: 'Export image with legend (PNG)' })
    .waitFor()
  // The force layout is seeded; wait until the settled view is rendered.
  await page.getByLabel('Zoom level').waitFor()
  await page.waitForTimeout(1500)
  await page.getByLabel('Image size').selectOption('social')
  const download = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Export image with legend (PNG)' })
    .click()
  const file = await (await download).path()
  const status = await page.locator('#export-framed-status').textContent()
  if (errors.length || !/^Exported \d+×\d+ PNG/.test(status ?? ''))
    throw new Error(`Export failed: ${status} ${errors.join('; ')}`)
  const png = await readFile(file)
  const target = new URL(
    './site-social-dependency-explorer.png',
    import.meta.url
  )
  await writeFile(target, png)
  const receipt = {
    image: 'scripts/site-social-dependency-explorer.png',
    sha256: createHash('sha256').update(png).digest('hex'),
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    siteRevision: revision,
    datasetRevision: dataset.provenance.revision,
    route: '/react/explorer/?dataset=workspace',
    action: 'Export image with legend (PNG), Image size: Social card 1200×630',
    colorScheme: 'light',
    browser: `Chromium ${browser.version()}`,
    status
  }
  await writeFile(
    new URL('./site-social-dependency-explorer.json', import.meta.url),
    `${JSON.stringify(receipt, null, 2)}\n`
  )
  console.log(JSON.stringify(receipt, null, 2))
} finally {
  await browser.close()
}
