import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'
import { bundleNotices } from './bundle-notices.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const installed = process.argv[3] && path.resolve(process.argv[3])
const example =
  installed || path.join(root, 'examples/vanilla/diagram-host-compatibility')
const outDir = installed
  ? path.join(installed, 'dist')
  : path.join(root, 'dist/examples/vanilla/diagram-host-compatibility')
await build({
  root: example,
  ...(installed
    ? { configFile: false, plugins: [bundleNotices()] }
    : { configFile: path.join(root, 'examples/vanilla/vite.config.ts') }),
  base: './',
  build: { outDir, emptyOutDir: true }
})
const server = await preview({
  root: example,
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0 }
})
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage()
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const external = []
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  const runtimeError = new Promise((_, reject) => {
    page.once('pageerror', reject)
  })
  const report = await Promise.race([
    runtimeError,
    (async () => {
      await page.goto(origin)
      const result = page.getByRole('status')
      await expect(result).not.toHaveText('Running', { timeout: 6000 })
      return JSON.parse(await result.textContent())
    })()
  ])
  assert.deepEqual(external, [])
  assert.equal(report.rectangles.undoRedo, true)
  assert.deepEqual(
    report.labels.map(({ dpr }) => dpr),
    [1, 2]
  )
  const evidence =
    JSON.stringify(
      { chromium: browser.version(), installed: Boolean(installed), ...report },
      null,
      2
    ) + '\n'
  if (process.argv[2]) await writeFile(process.argv[2], evidence)
  process.stdout.write(evidence)
} finally {
  try {
    await browser?.close()
  } finally {
    await server.close()
  }
}
