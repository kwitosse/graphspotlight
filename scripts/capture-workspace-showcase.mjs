/** Internal review capture; requires an already accepted, revision-matched local site. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'
import console from 'node:console'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const baseURL = process.argv[2]
if (!baseURL || !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/?$/.test(baseURL)) {
  throw new Error(
    'Pass the accepted local site origin, e.g. http://127.0.0.1:4173'
  )
}
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const codeRevision = git('rev-parse', 'HEAD')
if (git('status', '--porcelain')) {
  throw new Error(
    'Commit tracked source changes before capturing a revision-matched video'
  )
}
const servedRevision = (
  await (await globalThis.fetch(new URL('/revision.txt', baseURL))).text()
).trim()
if (servedRevision !== codeRevision)
  throw new Error('Served site revision differs from source HEAD')
const dataset = JSON.parse(
  await readFile(
    new URL(
      '../examples/react/explorer/src/workspace-dependencies.json',
      import.meta.url
    ),
    'utf8'
  )
)
const directory = path.join(
  root,
  'dist/review/workspace-showcase',
  codeRevision
)
await mkdir(directory, { recursive: true })
const viewport = { width: 1440, height: 1000 }
const browser = await chromium.launch({ headless: true })
const browserVersion = browser.version()
const context = await browser.newContext({
  viewport,
  recordVideo: { dir: directory, size: viewport },
  reducedMotion: 'reduce'
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
const dwell = () => page.waitForTimeout(4000)
const showWorkspace = () =>
  page
    .locator('.workspace')
    .evaluate((element) => element.scrollIntoView({ block: 'start' }))
const video = page.video()
const filename = path.join(directory, 'workspace-showcase.webm')
let capturePassed = false
try {
  await page.goto(new URL('/react/explorer/?dataset=workspace', baseURL).href)
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByLabel('Dataset provenance')).toContainText(
    `${dataset.packages.length} actual packages · ${dataset.dependencies.length} declared dependencies · MIT`
  )
  await dwell()
  await page
    .getByLabel('Find a component', { exact: true })
    .fill('@graphspotlight/react')
  await page
    .locator('.component-list')
    .getByRole('button', { name: '@graphspotlight/react Package', exact: true })
    .click()
  await showWorkspace()
  await dwell()
  await page
    .getByRole('button', {
      name: 'Inspect connection to @graphspotlight/engine',
      exact: true
    })
    .click()
  await expect(page.getByLabel('Selection details')).toContainText(
    '@graphspotlight/react declares @graphspotlight/engine in dependencies.'
  )
  await showWorkspace()
  await dwell()
  await page
    .getByRole('button', {
      name: 'Inspect @graphspotlight/engine',
      exact: true
    })
    .click()
  await expect(page.getByLabel('Selection details')).toContainText('MIT')
  await expect(page.getByLabel('Selection details')).toContainText('0.0.0')
  await showWorkspace()
  await dwell()
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result li')).toHaveText([
    '@graphspotlight/react',
    '@graphspotlight/core'
  ])
  await page.getByText('Trace a path', { exact: true }).click()
  await showWorkspace()
  await dwell()
  await page.getByLabel('Layout', { exact: true }).selectOption('hierarchical')
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  await showWorkspace()
  await dwell()
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
  await expect(page.getByLabel('Layout', { exact: true })).toHaveValue('force')
  await expect(page.locator('.canvas-footer')).toContainText(
    '14 components · 28 connections'
  )
  await showWorkspace()
  await dwell()
  await page
    .getByRole('button', { name: 'Explore @graphspotlight/react', exact: true })
    .click()
  await showWorkspace()
  await dwell()
  await expect(
    page.getByRole('heading', { name: '@graphspotlight/react', exact: true })
  ).toBeVisible()
  if (errors.length)
    throw new Error(`Browser errors during capture: ${errors.join('; ')}`)
  capturePassed = true
} finally {
  try {
    await context.close()
    if (capturePassed) {
      await video.saveAs(filename)
      await video.delete()
    }
  } finally {
    await browser.close()
  }
}
const durationSeconds = Number(
  execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filename
    ],
    { encoding: 'utf8' }
  ).trim()
)
if (!(durationSeconds >= 30 && durationSeconds <= 60))
  throw new Error(
    `Capture duration ${durationSeconds}s is outside 30–60 seconds`
  )
const sha256 = createHash('sha256')
  .update(await readFile(filename))
  .digest('hex')
const manifest = {
  codeRevision,
  datasetRevision: dataset.provenance.revision,
  capturedAt: new Date().toISOString(),
  browser: `Chromium ${browserVersion}`,
  viewport,
  durationSeconds,
  sha256,
  artifact: path.relative(root, filename),
  captureAssertions: 'passed',
  browserAcceptance:
    'Separate revision-matched explorer.spec.ts result required',
  visualReview: 'pending full playback',
  publication: 'Internal review only; no publication performed'
}
await writeFile(
  path.join(directory, 'manifest.json'),
  JSON.stringify(manifest, null, 2) + '\n'
)
console.log(JSON.stringify(manifest, null, 2))
