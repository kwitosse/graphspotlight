// Runs the built server like an assistant does and uses the view in a browser.
// Usage: node check.mjs [folder for pictures]
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import console from 'node:console'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { chromium } from '@playwright/test'
import { build } from 'esbuild'

const here = (file) => fileURLToPath(new URL(file, import.meta.url))
const pictures = process.argv[2]
if (pictures) await mkdir(pictures, { recursive: true })
const folder = await mkdtemp(path.join(tmpdir(), 'graphspotlight-check-'))

const connect = async (capabilities) => {
  const client = new Client({ name: 'check', version: '1' }, { capabilities })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [here('dist/cli.js')]
    })
  )
  return client
}
const ui = {
  extensions: {
    'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] }
  }
}
const client = await connect(ui)
const call = async (name, args) => {
  const result = await client.callTool({ name, arguments: args })
  assert.ok(!result.isError, JSON.stringify(result.content))
  return result
}
const textOf = ({ content }) => content[0].text
const idOf = (result) => textOf(result).match(/graph_id: (\w+)/)[1]

const { tools } = await client.listTools()
const uri = tools.find(({ name }) => name === 'show_graph')._meta.ui.resourceUri
const [{ text: html, mimeType }] = (await client.readResource({ uri })).contents
assert.equal(mimeType, 'text/html;profile=mcp-app')

const {
  outputFiles: [host]
} = await build({
  entryPoints: [here('check/host.ts')],
  bundle: true,
  write: false,
  format: 'iife'
})
const browser = await chromium.launch({
  executablePath: process.env.GRAPHSPOTLIGHT_CHROMIUM
})
const failures = []
async function openView(context, viewport, options = {}) {
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 2,
    ...options
  })
  page.on('pageerror', (error) => failures.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text())
  })
  await page.exposeFunction('callTool', (params) => client.callTool(params))
  // Chromium stops when a page without an address opens a sandboxed frame.
  await page.route('http://chat.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<html style="color-scheme:${context.theme}"><meta name="viewport" content="width=device-width"><body style="margin:16px;background:${context.theme === 'dark' ? '#262624' : '#fff'}">`
    })
  )
  await page.goto('http://chat.test/')
  await page.addScriptTag({ content: host.text })
  await page.evaluate(
    ([html, context]) => globalThis.chat.open(html, context),
    [
      html,
      {
        displayMode: 'inline',
        availableDisplayModes: ['inline', 'fullscreen'],
        platform: 'web',
        ...context
      }
    ]
  )
  const frame = page.frames().find((entry) => entry !== page.mainFrame())
  return {
    page,
    frame,
    send: (method, params) =>
      page.evaluate(
        ([method, params]) => globalThis.chat.bridge[method](params),
        [method, params]
      ),
    chat: (key) => page.evaluate((key) => globalThis.chat[key], key),
    async picture(name) {
      if (!pictures) return
      await page.waitForTimeout(700)
      await page.screenshot({ path: path.join(pictures, `${name}.png`) })
    }
  }
}
const saved = async (graph_id) => {
  // Positions reach the server shortly after the layout is done.
  for (let attempt = 0; attempt < 40; attempt++) {
    let text = ''
    for (;;) {
      const args = { graph_id, offset: text.length }
      const part = textOf(await call('load_graph', args))
      if (!part) break
      text += part
    }
    const { positions } = JSON.parse(text)
    if (positions) return positions
    await sleep(250)
  }
  throw new Error('The view did not save the positions.')
}

const input = {
  title: 'Checkout',
  nodes: [
    { id: 'web', label: 'Web shop', group: 'Frontend' },
    { id: 'app', label: 'Mobile app', group: 'Frontend' },
    { id: 'gateway', label: 'API gateway', group: 'Edge' },
    { id: 'cart', label: 'Cart', group: 'Service' },
    {
      id: 'payments',
      label: 'Payments',
      group: 'Service',
      details: 'Owner: Team Money\nOn call: yes'
    },
    { id: 'inventory', label: 'Inventory', group: 'Service' },
    { id: 'orders', label: 'Orders', group: 'Service' },
    { id: 'redis', label: 'Redis', group: 'Storage' },
    { id: 'postgres', label: 'Postgres', group: 'Storage' },
    { id: 'stripe', label: 'Stripe', group: 'External' }
  ],
  edges: [
    ['web', 'gateway'],
    ['app', 'gateway'],
    ['gateway', 'cart'],
    ['gateway', 'orders'],
    ['cart', 'redis', 'caches'],
    ['orders', 'payments', 'charges'],
    ['orders', 'inventory', 'reserves'],
    ['orders', 'postgres', 'writes'],
    ['inventory', 'postgres'],
    ['payments', 'stripe', 'calls']
  ].map(([source, target, label]) => ({
    source,
    target,
    ...(label && { label })
  }))
}

// The assistant writes the graph piece by piece.
const light = await openView({ theme: 'light' }, { width: 760, height: 640 })
const count = light.frame.locator('.graphspotlight-count')
await light.send('sendToolInputPartial', {
  arguments: { ...input, nodes: input.nodes.slice(0, 5), edges: undefined }
})
await count.getByText('4 nodes, 0 edges').waitFor()
await light.send('sendToolInputPartial', {
  arguments: { ...input, edges: input.edges.slice(0, 6) }
})
await count.getByText('10 nodes, 5 edges').waitFor()
await light.send('sendToolInput', { arguments: input })
const shown = await call('show_graph', input)
await light.send('sendToolResult', shown)
await count.getByText('10 nodes, 10 edges').waitFor()
const before = await saved(idOf(shown))
await light.picture('chat-light')

// Search, details, and what the assistant learns about it.
await light.frame.getByLabel('Find a node').first().fill('Payments')
await light.frame.getByLabel('Find a node').first().press('Enter')
await light.frame.getByRole('heading', { name: 'Payments' }).waitFor()
await light.frame.getByText('Owner: Team Money').last().waitFor()
await light.frame.getByRole('button', { name: '→ calls Stripe' }).waitFor()
await light.picture('details-light')
await light.page.waitForTimeout(500)
assert.match(
  (await light.chat('contexts')).at(-1).content[0].text,
  /"Checkout": Payments \(ID payments\)/
)
await light.frame.getByRole('button', { name: 'Ask about this' }).click()
await light.frame.getByRole('button', { name: 'Save as PNG' }).click()
await light.page.waitForTimeout(500)
assert.match(
  (await light.chat('messages'))[0].content[0].text,
  /"Payments" in the graph "Checkout"/
)
const [file] = await light.chat('files')
assert.ok(file.contents[0].resource.blob.length > 10_000)

// A change keeps the known nodes in place and marks the new one.
const changed = await call('update_graph', {
  graph_id: idOf(shown),
  set_nodes: [{ id: 'fraud', label: 'Fraud check', group: 'Service' }],
  add_edges: [{ source: 'payments', target: 'fraud', label: 'asks' }],
  remove_nodes: ['app']
})
const dark = await openView({ theme: 'dark' }, { width: 760, height: 640 })
await dark.send('sendToolInput', { arguments: { graph_id: idOf(shown) } })
await dark.send('sendToolResult', changed)
await dark.frame.getByText('10 nodes, 10 edges').waitFor()
await dark.frame.getByRole('heading', { name: 'Fraud check' }).waitFor()
await dark.picture('update-dark')
// The server already knew the old positions, so wait for the new node.
for (let attempt = 0; attempt < 40; attempt++) {
  if ((await saved(idOf(changed))).fraud) break
  await sleep(100)
}
const final = await saved(idOf(changed))
assert.ok(final.fraud)
for (const { id } of input.nodes)
  if (id !== 'app') assert.deepEqual(final[id], before[id])
await dark.frame.getByRole('button', { name: 'Full screen' }).click()
await dark.picture('fullscreen-dark')

// Processes appear as boxes in a card that is as high as they need.
const steps = [
  'Order',
  'Check stock',
  'Reserve',
  'Charge card',
  'Pack',
  'Ship',
  'Deliver'
]
const flow = {
  title: 'From order to delivery',
  layout: 'layers',
  nodes: steps.map((label, index) => ({
    id: index,
    label,
    group: index < 4 ? 'Shop' : 'Warehouse'
  })),
  edges: [
    ...steps.slice(1).map((_, index) => ({ source: index, target: index + 1 })),
    { source: 1, target: 'back', label: 'sold out', group: 'Problem' },
    { source: 3, target: 'back', label: 'declined', group: 'Problem' }
  ]
}
const flowView = await openView({ theme: 'light' }, { width: 760, height: 720 })
await flowView.send('sendToolInput', { arguments: flow })
const flowResult = await call('show_graph', flow)
assert.match(textOf(flowResult), /only mentioned in edges: back/)
await flowView.send('sendToolResult', flowResult)
await flowView.frame.getByText('8 nodes, 8 edges').waitFor()
await saved(idOf(flowResult))
await flowView.page.waitForTimeout(300)
const { height } = await flowView.frame.locator('.graph').boundingBox()
assert.ok(height > 500, `The card is only ${height} pixels high.`)
await flowView.picture('flow-light')
const followed = await call('follow_edges', {
  graph_id: idOf(flowResult),
  from: 'Pack',
  follow: 'incoming',
  steps: 2
})
assert.match(textOf(followed), /1 step \(1\): 3\n2 steps \(1\): 2$/)

// A large file reaches the view in parts and is arranged in a worker.
const rows = ['source,target,label']
for (let index = 1; index < 1200; index++)
  rows.push(
    `package-with-a-long-name-${Math.floor(Math.sqrt(index * 7)) % index},package-with-a-long-name-${index},needs`
  )
const table = path.join(folder, 'packages.csv')
await writeFile(table, rows.join('\n'))
const large = await call('show_graph_file', { path: table })
assert.ok(!JSON.stringify(large._meta).includes('package-with'))
const big = await openView({ theme: 'light' }, { width: 760, height: 640 })
await big.send('sendToolInput', { arguments: { path: table } })
await big.send('sendToolResult', large)
await big.frame.getByText('1,200 nodes, 1,199 edges').waitFor()
await saved(idOf(large))
await big.picture('file-large')

// A phone.
const phone = await openView(
  { theme: 'light', platform: 'mobile' },
  { width: 375, height: 667 },
  { hasTouch: true, isMobile: true }
)
await phone.send('sendToolInput', { arguments: input })
await phone.send(
  'sendToolResult',
  await call('show_graph', { ...input, highlight: ['payments'] })
)
await phone.frame.getByRole('heading', { name: 'Payments' }).waitFor()
await phone.picture('phone')

// A row that is too wide for a narrow chat runs from top to bottom.
const narrow = await openView({ theme: 'light' }, { width: 360, height: 700 })
const row = { ...input, layout: 'layers', direction: 'LR' }
await narrow.send('sendToolInput', { arguments: row })
const rowResult = await call('show_graph', row)
await narrow.send('sendToolResult', rowResult)
const places = Object.values(await saved(idOf(rowResult)))
const span = (axis) => {
  const values = places.map((point) => point[axis])
  return Math.max(...values) - Math.min(...values)
}
await narrow.picture('narrow')
assert.ok(span(1) > span(0), 'A narrow chat gets a column.')

// An error is readable.
const failed = await client.callTool({
  name: 'show_graph_file',
  arguments: { path: path.join(folder, 'missing.csv') }
})
assert.ok(failed.isError)
const error = await openView({ theme: 'light' }, { width: 760, height: 300 })
await error.send('sendToolResult', failed)
await error.frame.getByText('There is no file at').waitFor()

// A client without views gets a page that works on its own.
const plain = await connect({})
const answer = await plain.callTool({ name: 'show_graph', arguments: input })
const saved_page = answer.content[0].text.match(/browser: (.*\.html)/)[1]
assert.ok((await readFile(saved_page, 'utf8')).includes('Team Money'))
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
page.on('pageerror', (error) => failures.push(error.message))
await page.goto(pathToFileURL(saved_page).href)
await page.getByText('10 nodes, 10 edges').waitFor()
if (pictures) {
  await page.waitForTimeout(700)
  await page.screenshot({ path: path.join(pictures, 'page.png') })
}

assert.deepEqual(failures, [])
await browser.close()
await Promise.all([client.close(), plain.close()])
console.log('The server and the view work.')
