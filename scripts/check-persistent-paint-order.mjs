import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { build, preview } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const example = path.join(root, 'examples/vanilla/paint-order-repro')
const outDir = path.join(root, 'dist/examples/vanilla/paint-order-repro')
await build({
  root: example,
  configFile: path.join(root, 'examples/vanilla/vite.config.ts'),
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
  assert.equal(report.undoRestoredOriginal, true)
  assert.equal(report.redoRestoredEdit, true)
  assert.equal(report.sourceOrderUnchanged, true)
  const evidence =
    JSON.stringify({ chromium: browser.version(), ...report }, null, 2) + '\n'
  if (process.argv[2]) await writeFile(process.argv[2], evidence)
  process.stdout.write(evidence)
} finally {
  try {
    await browser?.close()
  } finally {
    await server.close()
  }
}
