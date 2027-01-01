import { build } from 'esbuild'
import {
  readFile,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route
} from '@playwright/test'
import { settledPixels } from './support/canvas.js'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

async function ready(page: Page): Promise<void> {
  await page.goto('/vanilla/csv-import/')
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
}

const status = (page: Page) => page.locator('#status')
const diagnostics = (page: Page) =>
  page.getByRole('list', { name: 'Import diagnostics' })
const ids = (page: Page) => page.locator('#graph')
const preview = (page: Page) =>
  page.getByRole('button', { name: 'Read columns' })
const importGraph = (page: Page) =>
  page.getByRole('button', { name: 'Import graph' })

async function finishHeldWorker(
  page: Page,
  start: () => Promise<unknown>,
  focus: Locator,
  outcome: 'continue' | 'abort' = 'continue'
): Promise<void> {
  const pattern = '**/import-worker-*.js'
  let held: Route | undefined
  let intercepted!: (route: Route) => void
  const requested = new Promise<Route>((resolve) => {
    intercepted = resolve
  })
  const hold = (route: Route) => {
    held = route
    intercepted(route)
  }
  await page.route(pattern, hold, { times: 1 })
  try {
    await start()
    const route = await requested
    await expect(status(page)).toHaveText('Processing locally…')
    await focus.focus()
    await expect(focus).toBeFocused()
    await route[outcome]()
    held = undefined
  } finally {
    await held?.abort().catch(() => {})
    await page.unroute(pattern, hold)
  }
}

test('the focused Cancel action hands off to an available control after worker success', async ({
  page
}) => {
  await ready(page)
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  const layout = page.getByRole('combobox', { name: 'Layout', exact: true })
  const importButton = importGraph(page)
  await page.locator('#nodes').fill('id,label\nx,Queue\ny,Database')
  await page.locator('#edges').fill('source,target\nx,y')

  await finishHeldWorker(page, () => preview(page).click(), cancel)
  await expect(status(page)).toContainText('Review the preview')
  await expect(importButton).toBeFocused()
  await expect(ids(page)).toHaveAttribute(
    'data-node-ids',
    '["api","worker","db"]'
  )

  await finishHeldWorker(page, () => importButton.click(), cancel)
  await expect(status(page)).toHaveText('Imported 2 nodes and 1 edge.')
  await expect(importButton).toBeFocused()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')

  await finishHeldWorker(page, () => layout.selectOption('grid'), cancel)
  await expect(status(page)).toHaveText('Presentation applied.')
  await expect(layout).toBeFocused()
  await expect(cancel).toBeDisabled()
})

test('worker failure hands off focused Cancel to Retry and a successful retry preserves input focus', async ({
  page
}) => {
  await ready(page)
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  const nodes = page.getByRole('textbox', { name: 'Node table', exact: true })
  await nodes.fill('id,label\nx,Queue\ny,Database')
  await page.locator('#edges').fill('source,target\nx,y')

  await finishHeldWorker(page, () => importGraph(page).click(), cancel, 'abort')
  await expect(status(page)).toContainText('Local processing failed.')
  await expect(retry).toBeFocused()
  await expect(cancel).toBeDisabled()
  await expect(ids(page)).toHaveAttribute(
    'data-node-ids',
    '["api","worker","db"]'
  )

  await finishHeldWorker(page, () => retry.click(), nodes)
  await expect(status(page)).toHaveText('Imported 2 nodes and 1 edge.')
  await expect(nodes).toBeFocused()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')
})

test('refreshing the pending preview keeps focus in the same records region', async ({
  page
}) => {
  await ready(page)
  await preview(page).click()
  await expect(status(page)).toContainText('Review the preview')

  for (const name of ['nodes records', 'edges records']) {
    const region = page.getByRole('region', { name, exact: true })
    await finishHeldWorker(page, () => preview(page).click(), region)
    await expect(status(page)).toContainText('Review the preview')
    await expect(region).toBeFocused()
  }

  // Replace the draft without clearing the current preview via an input event.
  await page.locator('#edges').evaluate((input: HTMLTextAreaElement) => {
    input.value = 'source,target'
  })
  const edges = page.getByRole('region', { name: 'edges records', exact: true })
  await finishHeldWorker(page, () => preview(page).click(), edges)
  await expect(status(page)).toContainText('Review the preview')
  await expect(edges).toHaveCount(0)
  await expect(preview(page)).toBeFocused()
  await expect(ids(page)).toHaveAttribute(
    'data-node-ids',
    '["api","worker","db"]'
  )
})

test('JSON file, typed mapping, endpoint and row diagnostics retain the valid canvas', async ({
  page
}) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page)
  const url = page.url()
  await page.getByLabel('Choose or drop a node file').setInputFiles({
    name: 'private-input-264.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        nodes: [
          { service: 12, caption: 'PrivateGateway264Marker' },
          { service: '012', caption: 'Worker' }
        ],
        edges: [{ upstream: 12, downstream: '012' }]
      })
    )
  })
  await expect(
    page.getByRole('region', { name: 'nodes records' })
  ).toContainText('PrivateGateway264Marker')
  await page
    .getByRole('combobox', { name: 'Node ID', exact: true })
    .selectOption('service')
  await page
    .getByRole('combobox', { name: 'Node label', exact: true })
    .selectOption('caption')
  await page
    .getByRole('combobox', { name: 'Edge source', exact: true })
    .selectOption('upstream')
  await page
    .getByRole('combobox', { name: 'Edge target', exact: true })
    .selectOption('downstream')
  await importGraph(page).focus()
  await page.keyboard.press('Enter')
  await expect(ids(page)).toHaveAttribute('data-node-ids', '[12,"012"]')
  await expect(importGraph(page)).toBeFocused()

  const canvas = page.locator('#graph canvas')
  const before = await settledPixels(canvas)
  await page.getByLabel('Graph JSON').fill(
    JSON.stringify({
      nodes: [{ service: 12 }, { service: '012' }],
      edges: [{ upstream: 12, downstream: 'missing' }]
    })
  )
  await importGraph(page).click()
  await expect(diagnostics(page)).toContainText('missing')
  await expect(status(page)).toContainText('Current graph retained')
  expect(
    await canvas.evaluate((surface: HTMLCanvasElement) => surface.toDataURL())
  ).toBe(before)
  await page.getByLabel('Graph JSON').fill('{"nodes":[{"wrong":12}]}')
  await importGraph(page).click()
  await expect(diagnostics(page)).toContainText('nodes row 1 (service)')
  await page
    .getByLabel('Graph JSON')
    .fill('{"nodes":[{"service":12},{"service":12}]}')
  await importGraph(page).click()
  await expect(diagnostics(page)).toContainText(/duplicate/i)
  await expect(ids(page)).toHaveAttribute('data-node-ids', '[12,"012"]')
  expect(page.url()).toBe(url)
  expect(decodeURIComponent(page.url())).not.toMatch(
    /PrivateGateway264Marker|private-input-264\.json/
  )
  expect(
    requests.every((request) => new URL(request).origin === new URL(url).origin)
  ).toBe(true)
  expect(requests.some((request) => request.includes('private-input'))).toBe(
    false
  )
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
})

test('format changes isolate custom mappings and retain valid graphs across invalid input and reset', async ({
  page
}) => {
  await ready(page)
  const format = page.getByRole('combobox', { name: 'Separator', exact: true })
  const nodeId = page.getByRole('combobox', { name: 'Node ID', exact: true })
  const nodeLabel = page.getByRole('combobox', {
    name: 'Node label',
    exact: true
  })
  const source = page.getByRole('combobox', {
    name: 'Edge source',
    exact: true
  })
  const target = page.getByRole('combobox', {
    name: 'Edge target',
    exact: true
  })
  const nodeText = page.locator('#nodes')
  const edgeText = page.locator('#edges')
  const customNodes = 'service,name\nx,Private API\ny,Private worker'
  const customEdges = 'from,to\nx,y'
  await nodeText.fill(customNodes)
  await edgeText.fill(customEdges)
  await preview(page).click()
  await expect(status(page)).toContainText('Review the preview')
  await nodeId.selectOption('service')
  await nodeLabel.selectOption('name')
  await source.selectOption('from')
  await target.selectOption('to')
  await importGraph(page).click()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')

  await format.selectOption('json')
  await expect(status(page)).toContainText('Default field mappings selected')
  await expect(nodeId).toHaveValue('id')
  await expect(source).toHaveValue('source')
  await expect(page.locator('#preview-result')).toBeHidden()
  await expect(nodeText).toHaveValue(customNodes)
  await expect(edgeText).toHaveValue(customEdges)
  const canonical = JSON.stringify({
    nodes: [{ id: 12, label: 'Gateway' }, { id: '012' }],
    edges: [{ source: 12, target: '012' }]
  })
  await nodeText.fill(canonical)
  // Canonical JSON works immediately; a preview must not be required to repair
  // field choices inherited from another format.
  await importGraph(page).click()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '[12,"012"]')
  await preview(page).click()
  await expect(
    page.getByRole('region', { name: 'nodes records' })
  ).toContainText('Gateway')
  await importGraph(page).click()
  await expect(status(page)).toHaveText('Imported 2 nodes and 1 edge.')
  const version = await ids(page).getAttribute('data-version')
  await nodeText.fill(
    '{"nodes":[{"id":"bad"}],"edges":[{"source":"bad","target":"missing"}]}'
  )
  await importGraph(page).click()
  await expect(diagnostics(page)).toContainText('missing')
  await expect(ids(page)).toHaveAttribute('data-version', version!)
  await expect(ids(page)).toHaveAttribute('data-node-ids', '[12,"012"]')

  await format.selectOption(',')
  await expect(status(page)).toContainText('Saved field mappings restored')
  await expect(diagnostics(page)).toBeHidden()
  await expect(nodeId).toHaveValue('service')
  await expect(nodeLabel).toHaveValue('name')
  await expect(source).toHaveValue('from')
  await expect(target).toHaveValue('to')
  await nodeText.fill(customNodes)
  await importGraph(page).click()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')

  await format.selectOption('json')
  await page.getByRole('button', { name: 'Load example input' }).click()
  await expect(status(page)).toContainText('Review the preview')
  await expect(nodeId).toHaveValue('id')
  await importGraph(page).click()
  await expect(ids(page)).toHaveAttribute(
    'data-node-ids',
    '["api","worker","db"]'
  )
  // Loading the JSON example does not erase the separate CSV mapping draft.
  await format.selectOption(',')
  await expect(nodeId).toHaveValue('service')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(status(page)).toHaveText('Imported 3 nodes and 2 edges.')
  await expect(nodeId).toHaveValue('id')
  await format.selectOption('json')
  await format.selectOption(',')
  await expect(nodeId).toHaveValue('id')
  await expect(source).toHaveValue('source')
})

test('custom JSON mappings remain visible on a return visit and reset clears them', async ({
  page
}) => {
  await ready(page)
  const format = page.getByRole('combobox', { name: 'Separator', exact: true })
  const nodeId = page.getByRole('combobox', { name: 'Node ID', exact: true })
  const source = page.getByRole('combobox', {
    name: 'Edge source',
    exact: true
  })
  const target = page.getByRole('combobox', {
    name: 'Edge target',
    exact: true
  })
  const draft = JSON.stringify({
    nodes: [{ service: 12 }, { service: '012' }],
    edges: [{ from: 12, to: '012' }]
  })
  await format.selectOption('json')
  await page.getByLabel('Graph JSON').fill(draft)
  await preview(page).click()
  await expect(status(page)).toContainText('Review the preview')
  await nodeId.selectOption('service')
  await source.selectOption('from')
  await target.selectOption('to')
  await importGraph(page).click()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '[12,"012"]')
  const version = await ids(page).getAttribute('data-version')
  await format.selectOption(',')
  await expect(nodeId).toHaveValue('id')
  await format.selectOption('json')
  await expect(status(page)).toContainText('Saved field mappings restored')
  await expect(page.getByLabel('Graph JSON')).toHaveValue(draft)
  await expect(nodeId).toHaveValue('service')
  await expect(nodeId.locator('option:checked')).toHaveText('service')
  await expect(source).toHaveValue('from')
  await expect(source.locator('option:checked')).toHaveText('from')
  await expect(target).toHaveValue('to')
  await expect(target.locator('option:checked')).toHaveText('to')
  await expect(page.locator('#preview-result')).toBeHidden()
  await expect(ids(page)).toHaveAttribute('data-version', version!)
  await importGraph(page).click()
  await expect(status(page)).toHaveText('Imported 2 nodes and 1 edge.')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(status(page)).toHaveText('Imported 3 nodes and 2 edges.')
  await format.selectOption('json')
  await expect(nodeId).toHaveValue('id')
  await expect(source).toHaveValue('source')
  await expect(target).toHaveValue('target')
})

test('CSV file, TSV drop, row and input limits, cancellation, retry and reset', async ({
  page
}) => {
  await ready(page)
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  const retry = page.getByRole('button', { name: 'Retry', exact: true })
  const availability = async (processing: boolean, retryAvailable: boolean) => {
    if (processing) await expect(cancel).toBeEnabled()
    else await expect(cancel).toBeDisabled()
    if (retryAvailable) await expect(retry).toBeEnabled()
    else await expect(retry).toBeDisabled()
    const cancelCopy = processing
      ? 'Cancel stops local processing and keeps the current graph.'
      : 'Cancel is unavailable: nothing is processing.'
    const retryCopy = processing
      ? 'Retry is unavailable while processing locally.'
      : retryAvailable
        ? 'Retry repeats the last action with the current input.'
        : 'Retry is unavailable: no failed or cancelled attempt.'
    await expect(page.locator('#cancel-help')).toHaveText(cancelCopy)
    await expect(page.locator('#retry-help')).toHaveText(retryCopy)
    await expect(page.locator('#cancel-help')).toBeVisible()
    await expect(page.locator('#retry-help')).toBeVisible()
    await expect(cancel).toHaveAccessibleDescription(cancelCopy)
    await expect(retry).toHaveAccessibleDescription(retryCopy)
  }
  await availability(false, false)
  await page.getByLabel('Choose or drop a node file').setInputFiles({
    name: 'nodes.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('id,label\nx,X\ny,Y')
  })
  await expect(status(page)).toContainText('Review the preview')
  await page
    .getByLabel('Edge table', { exact: true })
    .fill('source,target\nx,y')
  await importGraph(page).click()
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')

  await page
    .getByLabel('Edge table', { exact: true })
    .fill('source,target\nx,y,extra')
  await importGraph(page).click()
  await expect(diagnostics(page)).toContainText('edges line 2')
  await availability(false, true)
  await expect(
    page.getByRole('button', { name: 'Download graph', exact: true })
  ).toBeEnabled()
  await expect(
    page.getByRole('button', { name: 'Download graph', exact: true })
  ).toHaveAccessibleDescription(
    'Download graph saves the last successfully imported graph, even if a later import fails.'
  )
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')
  await page.getByLabel('Choose or drop a node file').setInputFiles({
    name: 'oversized.csv',
    mimeType: 'text/csv',
    buffer: Buffer.alloc(262_145, 'a')
  })
  await expect(diagnostics(page)).toContainText('256 KiB')
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')

  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(
      new File(['service\tcaption\n001\tQueue\n002\tDatabase'], 'nodes.tsv')
    )
    return data
  })
  await page.locator('#node-drop').dispatchEvent('drop', { dataTransfer })
  await page
    .getByLabel('Edge table', { exact: true })
    .fill('from\tto\n001\t002')
  await preview(page).click()
  await expect(status(page)).toContainText('Review the preview')
  await page
    .getByRole('combobox', { name: 'Node ID', exact: true })
    .selectOption('service')
  await page
    .getByRole('combobox', { name: 'Node label', exact: true })
    .selectOption('caption')
  await page
    .getByRole('combobox', { name: 'Edge source', exact: true })
    .selectOption('from')
  await page
    .getByRole('combobox', { name: 'Edge target', exact: true })
    .selectOption('to')

  const retainedRecipe = await page.locator('#recipe').inputValue()
  const retainedCanvas = await page
    .locator('#graph canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const retainedEdges = await page.locator('#edges').inputValue()
  let release!: () => void
  let intercepted!: () => void
  const blocked = new Promise<void>((done) => {
    release = done
  })
  const workerRequested = new Promise<void>((done) => {
    intercepted = done
  })
  let finishRoute!: () => void
  let routeStarted = false
  const routeFinished = new Promise<void>((done) => {
    finishRoute = done
  })
  const pattern = '**/import-worker-*.js'
  const holdWorker = async (route: Route) => {
    routeStarted = true
    intercepted()
    try {
      await blocked
      await route.abort().catch(() => {})
    } finally {
      finishRoute()
    }
  }
  await page.route(pattern, holdWorker, { times: 1 })
  try {
    await importGraph(page).click()
    await workerRequested
    await expect(status(page)).toHaveText('Processing locally…')
    await availability(true, false)
    await cancel.focus()
    await page.keyboard.press('Enter')
    await expect(status(page)).toContainText('Processing cancelled')
    await expect(ids(page)).toHaveAttribute('data-node-ids', '["x","y"]')
    await expect(page.getByRole('button', { name: 'Retry' })).toBeFocused()
    await availability(false, true)
    await expect(page.locator('#recipe')).toHaveValue(retainedRecipe)
    await expect(page.locator('#edges')).toHaveValue(retainedEdges)
    await expect(page.locator('#node-filename')).toHaveText('nodes.tsv')
    expect(
      await page
        .locator('#graph canvas')
        .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    ).toBe(retainedCanvas)
  } finally {
    release()
    if (routeStarted) await routeFinished
    // times: 1 removes the handler before its browser interception is torn down.
    // Finish that controlled transport barrier before starting the real retry.
    await page.unroute(pattern, holdWorker)
  }
  await expect(page.getByRole('button', { name: 'Retry' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(ids(page)).toHaveAttribute('data-node-ids', '["001","002"]')
  await expect(status(page)).toHaveText('Imported 2 nodes and 1 edge.')
  await availability(false, false)
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(ids(page)).toHaveAttribute(
    'data-node-ids',
    '["api","worker","db"]'
  )
})

async function download(page: Page, name: string): Promise<Buffer> {
  const result = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  const file = await result
  return readFile((await file.path())!)
}

async function fillCounts(page: Page): Promise<number> {
  return page.locator('#graph canvas').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas
      .getContext('2d')!
      .getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let offset = 0; offset < pixels.length; offset += 4) {
      if (
        pixels[offset] === 15 &&
        pixels[offset + 1] === 118 &&
        pixels[offset + 2] === 110
      )
        count++
    }
    return count
  })
}

test('fresh Vanilla and React consumers import the downloaded graph and reproduce the exported presentation', async ({
  page,
  context,
  browserName
}) => {
  await recordClipboardWrites(page)
  await ready(page)
  await page
    .getByRole('combobox', { name: 'Layout', exact: true })
    .selectOption('grid')
  await expect(status(page)).toHaveText('Presentation applied.')
  await page
    .getByRole('combobox', { name: 'Theme', exact: true })
    .selectOption('teal')
  await page
    .getByRole('combobox', { name: 'Node size', exact: true })
    .selectOption('24')
  await page.getByRole('checkbox', { name: 'Show labels' }).uncheck()
  await expect.poll(() => fillCounts(page)).toBeGreaterThan(100)
  const exported = await download(page, 'Download graph')
  const settings = await download(page, 'Download configuration')
  expect(JSON.parse(settings.toString())).toEqual({
    version: 1,
    layout: 'grid',
    theme: 'teal',
    nodeRadius: 24,
    showLabels: false
  })
  expect(
    JSON.parse(exported.toString()).nodes.map(({ id }: { id: unknown }) => id)
  ).toEqual(['api', 'worker', 'db'])

  const workspace = await mkdtemp(join(tmpdir(), 'graphora-consumer-'))
  const server = createServer((_request, response) =>
    response.writeHead(404).end()
  )
  try {
    for (const name of [
      'analytics',
      'core',
      'engine',
      'layouts',
      'renderer',
      'react'
    ]) {
      const packageDirectory = resolve('packages', name)
      const manifest: { name: string } = JSON.parse(
        await readFile(join(packageDirectory, 'package.json'), 'utf8')
      )
      const installed = join(workspace, 'node_modules', manifest.name)
      await mkdir(dirname(installed), { recursive: true })
      await symlink(packageDirectory, installed, 'dir')
    }
    for (const name of ['react', 'react-dom']) {
      await symlink(
        resolve('node_modules', name),
        join(workspace, 'node_modules', name),
        'dir'
      )
    }
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('No consumer server address')
    const modules = new Map<string, string>()
    server.removeAllListeners('request')
    server.on('request', (request, response) => {
      const url = request.url ?? ''
      if (url.endsWith('.js')) {
        response
          .writeHead(200, { 'Content-Type': 'text/javascript' })
          .end(modules.get(url))
      } else {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          .end(`<!doctype html>
          <input aria-label="Graph file" id="recipe-input" type="file">
          <output id="recipe-status" role="status"></output>
          <div id="graph" style="width:740px;height:400px"></div>
          <script type="module" src=".${url}.js"></script>`)
      }
    })
    for (const kind of ['vanilla', 'react'] as const) {
      await page
        .getByRole('combobox', { name: 'Recipe format', exact: true })
        .selectOption(kind)
      const permissions = clipboardPermissions(browserName)
      if (permissions.length > 0)
        await context.grantPermissions(permissions, {
          origin: new URL(page.url()).origin
        })
      await page.getByRole('button', { name: 'Copy recipe' }).click()
      await expect(page.locator('#export-status')).toHaveText('Recipe copied.')
      const recipe = (await readClipboard(page, browserName)) ?? ''
      expect(recipe).toBe(await page.getByLabel('Recipe source').inputValue())
      expect(recipe).not.toContain('Database')
      expect(recipe).toContain('createGridLayout')
      await writeFile(join(workspace, `${kind}.js`), recipe)
      const bundle = await build({
        absWorkingDir: workspace,
        entryPoints: [`${kind}.js`],
        bundle: true,
        platform: 'browser',
        format: 'esm',
        write: false
      })
      modules.set(`/${kind}.js`, bundle.outputFiles[0].text)
      const consumer = await context.newPage()
      await consumer.goto(`http://127.0.0.1:${address.port}/${kind}`)
      // Hold the actual File read to exercise the exported recipe's busy input.
      await consumer.evaluate(() => {
        const read = File.prototype.text
        const pending = new Promise<void>((resolve) => {
          Object.defineProperty(window, 'releaseRecipeRead', { value: resolve })
        })
        File.prototype.text = async function () {
          await pending
          return read.call(this)
        }
      })
      await consumer.getByLabel('Graph file').setInputFiles({
        name: 'graph.json',
        mimeType: 'application/json',
        buffer: exported
      })
      await expect(consumer.getByLabel('Graph file')).toBeDisabled()
      await expect(consumer.locator('#recipe-file-availability')).toBeVisible()
      await expect(
        consumer.getByLabel('Graph file')
      ).toHaveAccessibleDescription(
        'Choose another file after this local graph finishes loading.'
      )
      await consumer.evaluate(() =>
        (window as unknown as { releaseRecipeRead(): void }).releaseRecipeRead()
      )
      await expect(consumer.getByRole('status')).toHaveText(
        'Loaded 3 nodes and 2 edges.'
      )
      await expect(consumer.getByLabel('Graph file')).toBeEnabled()
      await expect(consumer.locator('#recipe-file-availability')).toBeEmpty()
      await expect.poll(() => fillCounts(consumer)).toBeGreaterThan(100)
      await consumer.close()
    }
  } finally {
    server.closeAllConnections()
    server.close()
    await rm(workspace, { recursive: true, force: true })
  }
})

test('Import actions explain initial availability before the app starts', async ({
  page
}) => {
  await page.route('**/*.js', (route) => route.abort())
  await page.goto('/vanilla/csv-import/')
  for (const [name, id, description] of [
    ['Cancel', 'cancel-help', 'Cancel is unavailable: nothing is processing.'],
    [
      'Download graph',
      'download-help',
      'Download graph is unavailable until an import succeeds.'
    ],
    [
      'Retry',
      'retry-help',
      'Retry is unavailable: no failed or cancelled attempt.'
    ]
  ]) {
    const button = page.getByRole('button', { name, exact: true })
    await expect(button).toBeDisabled()
    await expect(page.locator(`#${id}`)).toHaveText(description)
    await expect(page.locator(`#${id}`)).toBeVisible()
    await expect(button).toHaveAccessibleDescription(description)
  }
})
