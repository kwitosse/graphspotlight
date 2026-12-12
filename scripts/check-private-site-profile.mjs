import assert from 'node:assert/strict'
import console from 'node:console'
import { once } from 'node:events'
import { lstat, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { demo, inspectProfile, readProfile } from './private-site-profile.mjs'

if (process.argv.length !== 3)
  throw new Error('Pass the private site run directory printed by the builder.')
const root = fileURLToPath(new URL('../', import.meta.url))
const run = path.resolve(process.argv[2])
const inventoryPath = path.join(run, 'inventory.json')
if (!(await lstat(run)).isDirectory() || !(await lstat(inventoryPath)).isFile())
  throw new Error('Expected a regular candidate run and inventory.')
const files = await readProfile(path.join(run, 'site'))
const inventory = inspectProfile(files, {
  source: await readFile(path.join(root, demo, 'index.html'), 'utf8'),
  license: await readFile(path.join(root, 'LICENSE'))
})
assert.equal(
  await readFile(inventoryPath, 'utf8'),
  JSON.stringify(inventory, null, 2) + '\n',
  'The site inventory or hashes changed after build.'
)

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
}
const server = createServer((request, response) => {
  const key = request.url === '/' ? 'index.html' : request.url?.slice(1)
  if (request.method !== 'GET' || !files.has(key)) {
    response.writeHead(404).end()
    return
  }
  response
    .writeHead(200, {
      'Content-Type': contentTypes[path.extname(key)],
      'X-Content-Type-Options': 'nosniff'
    })
    .end(files.get(key))
})

server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = `http://127.0.0.1:${server.address().port}`
try {
  for (const route of ['/', ...inventory.map(({ path }) => '/' + path)]) {
    const response = await globalThis.fetch(origin + route)
    assert.equal(response.status, 200, route)
    await response.arrayBuffer()
  }
  for (const route of [
    '/storybook/index.html',
    '/source/',
    '/source/examples/vanilla/quick-start/src/main.ts.html',
    '/vanilla/quick-start/source.tar',
    '/docs/',
    '/docs/api/reference/index.html',
    '/gallery/',
    '/manifest.json',
    '/revision.txt',
    '/inventory.json',
    '/.git/HEAD',
    '/.env',
    '/examples/vanilla/quick-start/src/main.ts',
    '/assets/',
    ...inventory
      .filter(({ path }) => path.endsWith('.js'))
      .map(({ path }) => '/' + path + '.map')
  ]) {
    const response = await globalThis.fetch(origin + route)
    assert.equal(response.status, 404, route)
  }

  const browser = await chromium.launch({
    executablePath: process.env.GRAPHSPOTLIGHT_PRIVATE_SITE_CHROMIUM
  })
  try {
    for (const width of [1440, 390]) {
      const touch = width === 390
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        hasTouch: touch,
        isMobile: touch
      })
      try {
        let pageErrors = 0
        let unexpectedRequests = 0
        page.on('pageerror', () => {
          pageErrors += 1
        })
        await page.route('**/*', (route) => {
          const url = new URL(route.request().url())
          if (
            url.origin === origin &&
            (url.pathname === '/' || files.has(url.pathname.slice(1)))
          )
            return route.continue()
          unexpectedRequests += 1
          return route.abort()
        })
        await page.addInitScript(() => {
          globalThis.document.addEventListener(
            'securitypolicyviolation',
            () => {
              globalThis.document.documentElement.dataset.policyViolation =
                'true'
            }
          )
        })
        await page.goto(origin, { waitUntil: 'networkidle' })
        const canvas = page.locator('canvas')
        await expect(canvas).toBeVisible()
        const inspect = page.getByRole('button', {
          name: 'Inspect Gateway → Orders'
        })
        const addPayments = page.getByRole('button', { name: 'Add Payments' })
        if (touch) await inspect.tap()
        else {
          await page.keyboard.press('Tab')
          await expect(inspect).toBeFocused()
          await page.keyboard.press('Enter')
        }
        await expect(page.locator('#clicked')).toHaveText('Gateway → Orders')
        const pixels = () => canvas.evaluate((element) => element.toDataURL())
        const before = await pixels()
        assert.ok(before.startsWith('data:image/png;base64,'))
        if (touch) await addPayments.tap()
        else {
          await page.keyboard.press('Tab')
          await expect(addPayments).toBeFocused()
          await page.keyboard.press('Enter')
          await expect(inspect).toBeFocused()
        }
        await expect(page.locator('#updated')).toHaveText('Payments added.')
        await expect(page.locator('#clicked')).toHaveText('Gateway → Orders')
        await expect(addPayments).toBeDisabled()
        await expect(page.getByRole('img')).toHaveAccessibleName(
          'Gateway connects to Orders, which connects to Database and Payments'
        )
        await expect.poll(pixels).not.toBe(before)
        assert.ok(
          await page.evaluate(
            () =>
              globalThis.document.documentElement.scrollWidth <=
              globalThis.innerWidth
          )
        )
        await expect(page.locator('[data-policy-violation]')).toHaveCount(0)
        assert.equal(pageErrors, 0, 'Unexpected browser exception.')
        assert.equal(unexpectedRequests, 0, 'Unexpected browser request.')
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
}
console.log(
  'Private site inventory, HTTP routes, desktop keyboard and mobile touch verified.'
)
