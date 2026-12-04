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
const example = installed || path.join(root, 'examples/vanilla/graphml-profile')
const outDir = installed
  ? path.join(installed, 'dist')
  : path.join(root, 'dist/examples/vanilla/graphml-profile')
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
  page.setDefaultTimeout(6000)
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const external = []
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  await page.goto(origin)
  const status = page.getByRole('status')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByLabel('GraphML input')
  const partner = page.getByLabel('JSON sidecar input')
  const graphOutput = page.getByLabel('GraphML output')
  const sidecarOutput = page.getByLabel('JSON sidecar output')
  const accepted = page.locator('#accepted')
  const open = () => button('Open template').click()
  const save = () => button('Export opened template').click()
  const addCustomer = (xml, value) =>
    xml
      .replace(
        '<graph id=',
        '<key id="gs_tpl_customer" for="graph" attr.type="string"/><key id="customer" for="graph" attr.type="string"/><graph id='
      )
      .replace(
        '<data key="gs_tpl_version">',
        '<data key="gs_tpl_customer">' +
          value +
          '</data><data key="customer">unprefixed</data><data key="gs_tpl_version">'
      )

  await open()
  await expect(status).toHaveText('Migrated profile 1 to 2. 3 nodes, 4 edges.')
  const flat = await accepted.textContent()
  await save()
  const flatXml = await graphOutput.inputValue()
  assert.match(flatXml, /gs_tpl_node_width/)
  await expect(sidecarOutput).toHaveValue('')
  await input.fill(flatXml)
  await open()
  await expect(status).toHaveText('Opened profile 2. 3 nodes, 4 edges.')
  assert.deepEqual(JSON.parse(await accepted.textContent()), JSON.parse(flat))
  await save()
  await expect(graphOutput).toHaveValue(flatXml)

  await button('Load legacy example').click()
  const legacyXml = await input.inputValue()
  for (const [source, value, message] of [
    [legacyXml, 'opaque-v1', 'Migrated profile 1 to 2. 3 nodes, 4 edges.'],
    [flatXml, 'opaque-v2', 'Opened profile 2. 3 nodes, 4 edges.']
  ]) {
    await input.fill(addCustomer(source, value))
    await open()
    await expect(status).toHaveText(message)
    const readCustomer = async () =>
      JSON.parse(await accepted.textContent()).graphData
    assert.equal((await readCustomer()).gs_tpl_customer, value)
    assert.equal((await readCustomer()).customer, 'unprefixed')
    await save()
    const written = await graphOutput.inputValue()
    assert.ok(
      written.includes('<data key="gs_tpl_customer">' + value + '</data>')
    )
    await input.fill(written)
    await open()
    await expect(status).toHaveText('Opened profile 2. 3 nodes, 4 edges.')
    assert.equal((await readCustomer()).gs_tpl_customer, value)
    assert.equal((await readCustomer()).customer, 'unprefixed')
  }

  await button('Load nested example').click()
  await expect(status).toHaveText('Nested example ready to open.')
  await open()
  await expect(status).toHaveText(
    'Opened profile 2 with verified sidecar. 3 nodes, 4 edges.'
  )
  const nested = await accepted.textContent()
  await save()
  const xml = await graphOutput.inputValue()
  const sidecar = await sidecarOutput.inputValue()
  await input.fill(xml)
  await partner.fill(sidecar)
  await open()
  await expect(status).toContainText('with verified sidecar')
  await expect(accepted).toHaveText(nested)
  const structure = JSON.parse(nested).structure
  assert.deepEqual(structure[0][1], ['relays', 'region', ['002']])
  assert.deepEqual(structure[2], [
    ['001', 'out', 'in'],
    ['parallel', 'out', null],
    ['loop', 'out', 'in']
  ])
  await partner.fill('')
  await open()
  await expect(status).toContainText('SIDECAR_REQUIRED')
  await partner.fill(sidecar)
  await input.fill(xml.replace('Gate &amp; relay', 'Different gate'))
  await open()
  await expect(status).toContainText('SIDECAR_GRAPH')
  await input.fill(xml)
  const invalidPort = JSON.parse(sidecar)
  invalidPort[4][0] = ['001', 'missing', 'in']
  await partner.fill(JSON.stringify(invalidPort))
  await open()
  await expect(status).toContainText('SIDECAR_STRUCTURE')
  await expect(accepted).toHaveText(nested)
  await save()
  await expect(graphOutput).toHaveValue(xml)
  await expect(sidecarOutput).toHaveValue(sidecar)

  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  const result = {
    chromium: browser.version(),
    installed: Boolean(installed),
    passed: [
      'explicit legacy migration and idempotent flat output',
      'opaque prefixed and unprefixed keys survive profile 1 migration and direct profile 2 import',
      'nested sidecar and directed parallel and loop ports',
      'missing partner, mismatched graph, and invalid port retain the last accepted pair'
    ],
    graphml: xml,
    sidecar
  }
  if (process.argv[2])
    await writeFile(process.argv[2], JSON.stringify(result, null, 2) + '\n')
  process.stdout.write(result.passed.join('\n') + '\n')
} finally {
  try {
    await browser?.close()
  } finally {
    await server.close()
  }
}
