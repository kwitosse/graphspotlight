import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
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
  const allowed = ['/', ...inventory.map(({ path }) => '/' + path)]
  for (const route of allowed) {
    const key = route === '/' ? 'index.html' : route.slice(1)
    const response = await globalThis.fetch(origin + route, {
      redirect: 'error'
    })
    assert.equal(response.status, 200, route)
    assert.equal(
      response.headers.get('content-type'),
      contentTypes[path.extname(key)],
      route
    )
    assert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      files.get(key),
      route
    )
  }
  const denied = [
    '/storybook/',
    '/storybook/index.html',
    '/storybook/iframe.html',
    '/storybook/index.json',
    '/storybook/coverage.json',
    '/source/',
    '/source/examples/vanilla/quick-start/src/main.ts',
    '/source/examples/vanilla/quick-start/src/main.ts.html',
    '/source/examples/vanilla/quick-start/index.html.txt',
    '/source-viewer.js',
    '/source.tar',
    '/vanilla/quick-start/source.tar',
    '/react/quick-start/source.tar',
    '/geo-maplibre/source.tar',
    '/docs/',
    '/docs/index.html',
    '/docs/examples/index.html',
    '/docs/api/reference/index.html',
    '/gallery/',
    '/gallery/index.html',
    '/manifest.json',
    '/revision.txt',
    '/inventory.json',
    '/.git/HEAD',
    '/.env',
    '/package.json',
    '/README.md',
    '/examples/vanilla/quick-start/src/main.ts',
    '/assets/',
    ...inventory
      .filter(({ path }) => path.startsWith('assets/'))
      .map(({ path }) => '/' + path + '.map')
  ]
  for (const route of denied) {
    const response = await globalThis.fetch(origin + route, {
      redirect: 'error'
    })
    assert.equal(response.status, 404, route)
    assert.equal((await response.arrayBuffer()).byteLength, 0, route)
  }
  console.log(
    `Verified ${allowed.length} byte-identical responses and ${denied.length} empty 404s.`
  )

  const browser = await chromium.launch({
    executablePath: process.env.GRAPHSPOTLIGHT_PRIVATE_SITE_CHROMIUM
  })
  try {
    for (const width of [1440, 390, 320]) {
      const touch = width < 1440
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
        await page.goto(origin + (width === 320 ? '/index.html' : '/'), {
          waitUntil: 'networkidle'
        })
        const canvas = page.locator('canvas')
        await expect(canvas).toBeVisible()
        const pixels = () => canvas.evaluate((element) => element.toDataURL())
        const button = (name) => page.getByRole('button', { name, exact: true })
        const gateway = button('Inspect Gateway → Orders')
        const add = button('Add Payments')
        const database = button('Inspect Orders → Database')
        const payments = button('Inspect Orders → Payments')
        const selected = page.locator('#clicked')
        const pressed = page.getByRole('button', { pressed: true })
        const graph = page.getByRole('img')
        await expect(graph).toHaveAccessibleName(
          'Gateway connects to Orders, which connects to Database'
        )
        await expect(selected).toHaveText('Select a dependency.')
        await expect(pressed).toHaveCount(0)
        await expect(database).toHaveAttribute('aria-pressed', 'false')
        await expect(payments).toHaveCount(0)

        async function inspect(control, label) {
          const before = await pixels()
          assert.ok(before.startsWith('data:image/png;base64,'))
          if (touch) await control.tap()
          else {
            await page.keyboard.press('Tab')
            await expect(control).toBeFocused()
            await page.keyboard.press('Enter')
            await expect(control).toBeFocused()
          }
          await expect(selected).toHaveText(label)
          await expect(control).toHaveAttribute('aria-pressed', 'true')
          await expect(pressed).toHaveCount(1)
          await expect.poll(pixels).not.toBe(before)
        }

        await inspect(gateway, 'Gateway → Orders')
        const before = await pixels()
        if (touch) await add.tap()
        else {
          await page.keyboard.press('Tab')
          await expect(add).toBeFocused()
          await page.keyboard.press('Enter')
          await expect(gateway).toBeFocused()
        }
        await expect(page.locator('#updated')).toHaveText('Payments added.')
        await expect(add).toBeDisabled()
        await expect(selected).toHaveText('Gateway → Orders')
        await expect(gateway).toHaveAttribute('aria-pressed', 'true')
        await expect(pressed).toHaveCount(1)
        await expect(payments).toHaveAttribute('aria-pressed', 'false')
        await expect(graph).toHaveAccessibleName(
          'Gateway connects to Orders, which connects to Database and Payments'
        )
        await expect.poll(pixels).not.toBe(before)
        await inspect(database, 'Orders → Database')
        await inspect(payments, 'Orders → Payments')
        assert.ok(
          await page.getByRole('button').evaluateAll(
            (buttons) =>
              globalThis.document.documentElement.scrollWidth <=
                globalThis.innerWidth &&
              buttons.every((item) => {
                const rect = item.getBoundingClientRect()
                return (
                  rect.height >= 44 &&
                  rect.left >= 0 &&
                  rect.right <= globalThis.innerWidth &&
                  rect.top >= 0 &&
                  rect.bottom <= globalThis.innerHeight &&
                  globalThis.document.elementFromPoint(
                    rect.x + rect.width / 2,
                    rect.y + rect.height / 2
                  ) === item
                )
              })
          ),
          `Obscured or undersized controls at ${width}px.`
        )
        await expect(page.locator('[data-policy-violation]')).toHaveCount(0)
        assert.equal(pageErrors, 0, 'Unexpected browser exception.')
        assert.equal(unexpectedRequests, 0, 'Unexpected browser request.')
        console.log(
          `${width}px ${touch ? 'touch' : 'keyboard'} verified all three dependencies.`
        )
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
