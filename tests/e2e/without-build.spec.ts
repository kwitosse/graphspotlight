import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

const read = (path: string) =>
  readFile(new URL(`../../${path}`, import.meta.url), 'utf8')

const servers: Server[] = []
/** A server on its own address, as a CDN is. */
async function serve(
  files: Record<string, string>,
  headers: Record<string, string> = {}
): Promise<string> {
  const server = createServer((request, response) => {
    const body = files[request.url ?? '']
    response.writeHead(body === undefined ? 404 : 200, {
      'content-type': request.url?.endsWith('.js')
        ? 'text/javascript'
        : 'text/html',
      ...headers
    })
    response.end(body)
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

const cdn = async () =>
  `${await serve(
    { '/lib.js': await read('packages/standalone/dist/graphspotlight.js') },
    { 'access-control-allow-origin': '*' }
  )}/lib.js`

const workerPage = (library: string) => `<!doctype html>
<p id="result"></p>
<script type="module">
  import * as lib from '${library}'
  const graph = lib.createGraphStore({
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ id: 'e', source: 'a', target: 'b' }]
  }).snapshot()
  const results = []
  for (const create of [
    lib.createBrowserWorkerHierarchicalLayout,
    lib.createBrowserWorkerIncrementalLayout,
    lib.createBrowserWorkerForceLayout
  ]) {
    const layout = create()
    results.push(
      await layout.run(graph, {}).then(
        (result) => result.positions.length,
        (error) => error.message
      )
    )
    layout.dispose()
  }
  document.querySelector('#result').textContent = results.join(' | ')
</script>`

test.afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

test('the page from the guide draws a graph and selects a node', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const html = (await read('examples/without-build/index.html')).replace(
    /https:\/\/cdn\.jsdelivr\.net[^']+/,
    await cdn()
  )
  await page.goto(await serve({ '/': html }))
  const graph = page.locator('#graph')
  await expect(graph.locator('canvas').first()).toBeVisible()
  await expect(async () => {
    // Gateway is the only node on its level, in the middle of the page.
    const box = (await graph.boundingBox())!
    for (const part of [0.3, 0.32, 0.34, 0.36, 0.38]) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height * part)
      if ((await page.locator('#details').textContent()) === 'Gateway') return
    }
    throw new Error('Gateway is not selected.')
  }).toPass()
  expect(errors).toEqual([])
})

test('layouts run in a worker when the library has another address', async ({
  page
}) => {
  await page.goto(await serve({ '/': workerPage(await cdn()) }))
  await expect(page.locator('#result')).toHaveText('2 | 2 | 2')
})

test('a blocked worker says what the page has to allow', async ({ page }) => {
  const library = await cdn()
  await page.goto(
    await serve(
      { '/': workerPage(library) },
      {
        'content-security-policy': `script-src 'unsafe-inline' ${new URL(library).origin}`
      }
    )
  )
  await expect(page.locator('#result')).toContainText('worker-src blob:')
})
