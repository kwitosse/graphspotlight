/* global console, document, fetch, WebSocket */
/**
 * Opens the example notebook in a real JupyterLab and checks what Python and
 * the browser tell each other. Usage:
 *
 *   node scripts/check-python-notebook.mjs [python] [screenshot folder]
 *
 * The Python environment needs jupyterlab, networkx, pandas and this package.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, URL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('@playwright/test')
const [python = 'python3', screenshots] = process.argv.slice(2)
const folder = await mkdtemp(path.join(tmpdir(), 'graphspotlight-notebook-'))
await cp(
  fileURLToPath(
    new URL('../python/examples/introduction.ipynb', import.meta.url)
  ),
  path.join(folder, 'introduction.ipynb')
)
const port = 18000 + (process.pid % 2000)
const server = spawn(
  python,
  [
    '-m',
    'jupyter',
    'lab',
    '--no-browser',
    '--allow-root',
    '--ip=127.0.0.1',
    `--port=${port}`,
    '--ServerApp.port_retries=0',
    '--IdentityProvider.token=',
    `--ServerApp.root_dir=${folder}`
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] }
)
let log = ''
server.stderr.on('data', (data) => (log += data))
const base = `http://127.0.0.1:${port}`
let browser

try {
  await waitFor(async () => (await fetch(`${base}/api`)).ok, 'JupyterLab')
  browser = await chromium.launch({
    executablePath: process.env.GRAPHSPOTLIGHT_CHROMIUM || undefined
  })
  const page = await browser.newPage({
    viewport: { width: 1100, height: 900 },
    deviceScaleFactor: 2
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (/graphspotlight/i.test(message.text())) errors.push(message.text())
  })
  await page.goto(`${base}/lab/tree/introduction.ipynb?reset`)
  const notebook = page.locator('.jp-Notebook')
  await notebook.waitFor()
  // The first start asks about news.
  const news = page.getByRole('button', { name: 'No', exact: true })
  await news.click({ timeout: 5000 }).catch(() => {})
  // The kernel is ready once a cell returns something.
  await waitFor(async () => {
    const { length } = await (await fetch(`${base}/api/kernels`)).json()
    return length > 0
  }, 'the kernel')

  /** Runs new code below the notebook and returns what it prints. */
  let calls = 0
  const kernel = await openKernel()
  async function evaluate(code) {
    calls += 1
    return JSON.parse(await kernel(`import json; print(json.dumps(${code}))`))
  }
  async function openKernel() {
    const [{ id }] = await (await fetch(`${base}/api/kernels`)).json()
    const socket = new WebSocket(
      `ws://127.0.0.1:${port}/api/kernels/${id}/channels`
    )
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = reject
    })
    return (code) =>
      new Promise((resolve, reject) => {
        const message = `check-${calls}-${Date.now()}`
        let output = ''
        const listen = ({ data }) => {
          const reply = JSON.parse(data)
          if (reply.parent_header?.msg_id !== message) return
          if (reply.msg_type === 'stream') output += reply.content.text
          if (reply.msg_type === 'error')
            reject(new Error(reply.content.traceback.join('\n')))
          if (
            reply.msg_type === 'status' &&
            reply.content.execution_state === 'idle'
          ) {
            socket.removeEventListener('message', listen)
            resolve(output)
          }
        }
        socket.addEventListener('message', listen)
        socket.send(
          JSON.stringify({
            channel: 'shell',
            header: {
              msg_id: message,
              msg_type: 'execute_request',
              username: '',
              session: 'check',
              version: '5.3'
            },
            parent_header: {},
            metadata: {},
            content: {
              code,
              silent: false,
              store_history: false,
              allow_stdin: false
            }
          })
        )
      })
  }

  const runCells = async (count) => {
    for (let index = 0; index < count; index += 1) {
      await page.keyboard.press('Shift+Enter')
      await sleep(150)
    }
  }
  await notebook.locator('.jp-Cell').first().click()
  await runCells(4)
  const view = notebook.locator('.graphspotlight').first()
  await view.waitFor({ timeout: 30_000 })
  await waitFor(
    async () => (await evaluate('len(view.positions)')) === 77,
    'the layout'
  )
  const before = await evaluate(
    '{k: list(v) for k, v in view.positions.items()}'
  )
  await screenshot('1-networkx')

  // A plain wheel belongs to the notebook, Ctrl with the wheel to the graph.
  await view.scrollIntoViewIfNeeded()
  const stage = view.locator('.graphspotlight-stage')
  const canvas = async () =>
    stage
      .locator('canvas')
      .first()
      .evaluate((element) => element.toDataURL())
  const picture = await canvas()
  await stage.hover({ position: { x: 5, y: 5 } })
  await page.mouse.wheel(0, 40)
  await sleep(300)
  assert.equal(await canvas(), picture, 'The plain wheel changed the graph.')

  // Browser to Python: search selects the node.
  const search = view.getByRole('combobox', { name: 'Find a node' })
  await search.fill('Valjean')
  await search.press('Enter')
  await waitFor(
    async () => (await evaluate('view.selected_nodes'))[0] === 'Valjean',
    'the selection in Python'
  )
  // A click on the centered node keeps it, one on the background clears it.
  await sleep(600)
  await stage.click({ position: { x: 4, y: 4 } })
  await waitFor(
    async () => (await evaluate('view.selected_nodes')).length === 0,
    'the cleared selection'
  )
  const box = await stage.boundingBox()
  await stage.click({ position: { x: box.width / 2, y: box.height / 2 } })
  await waitFor(
    async () => (await evaluate('view.selected_nodes'))[0] === 'Valjean',
    'the clicked node in Python'
  )
  await view.getByRole('button', { name: 'Show the whole graph' }).click()

  // Python to browser: the update keeps every known node where it was.
  await kernel(
    'grown = characters.copy(); grown.add_edge("Valjean", "New character", weight=5)\n' +
      'view.update(grown, node_color="degree")'
  )
  await waitFor(
    async () => (await evaluate('len(view.positions)')) === 78,
    'the new node'
  )
  const after = await evaluate(
    '{k: list(v) for k, v in view.positions.items()}'
  )
  for (const [name, [x, y]] of Object.entries(before))
    assert.ok(
      Math.hypot(after[name][0] - x, after[name][1] - y) < 0.05,
      `${name} moved from ${x}, ${y} to ${after[name]}.`
    )
  await screenshot('2-update')

  // Dragging reaches Python.
  await kernel('view.focus("New character")')
  await sleep(800)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const target = await stage.boundingBox()
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height / 2
  )
  await page.mouse.down()
  await page.mouse.move(
    target.x + target.width / 2 + 60,
    target.y + target.height / 2 + 30,
    { steps: 5 }
  )
  await page.mouse.up()
  await waitFor(async () => {
    const [x] = await evaluate('list(view.positions["New character"])')
    return Math.abs(x - after['New character'][0]) > 10
  }, 'the dragged position in Python')

  // Our menu opens instead of the one of the notebook.
  await stage.click({ position: { x: 4, y: 4 } })
  await page.mouse.move(
    target.x + target.width / 2 + 60,
    target.y + target.height / 2 + 30
  )
  await page.mouse.click(
    target.x + target.width / 2 + 60,
    target.y + target.height / 2 + 30,
    { button: 'right' }
  )
  await page.getByRole('menuitem', { name: 'Hide', exact: true }).click()
  await view.getByText('1 hidden').waitFor()
  assert.equal(await page.locator('.lm-Menu').count(), 0)
  await view.getByRole('button', { name: 'Show all' }).click()

  // Notes from Python and from people, and pictures that Python writes.
  await kernel(
    'view.update(notes=[{"text": "Main character", "node": "Valjean"}], analysis=True, before=characters)'
  )
  await view.getByRole('button', { name: /^Notes/ }).click()
  await view.getByRole('button', { name: 'Add note' }).click()
  await view.getByRole('textbox', { name: 'Text' }).fill('From the browser')
  await view.getByRole('button', { name: 'Save', exact: true }).click()
  await waitFor(
    async () =>
      (await evaluate('[note["text"] for note in view.notes]')).join() ===
      'Main character,From the browser',
    'the note in Python'
  )
  await view.getByText('Changes', { exact: true }).waitFor()
  await screenshot('5-panels')
  for (const [name, start] of [
    ['graph.svg', '<svg'],
    ['graph.pdf', '%PDF'],
    ['graph.png', 'PNG']
  ]) {
    await kernel(`view.save_image("${name}")`)
    await waitFor(async () => {
      const file = await readFile(path.join(folder, name), 'latin1')
      return file.slice(0, 200).includes(start)
    }, name)
  }
  await kernel('view.update(notes=False, analysis=False, before=None)')

  // The rest of the notebook runs, and the view follows the dark theme.
  await notebook
    .getByRole('heading', { name: 'Work with the selection' })
    .click()
  await runCells(9)
  await waitFor(
    async () => (await evaluate('len(services.positions)')) === 7,
    'the table of edges'
  )
  const services = notebook.locator('.graphspotlight').nth(1)
  await services.scrollIntoViewIfNeeded()
  await services.getByText('From', { exact: true }).waitFor()
  await services.getByRole('button', { name: /^Nodes/ }).click()
  await services
    .getByRole('row', { name: /Checkout/ })
    .getByRole('checkbox')
    .click()
  await waitFor(
    async () => (await evaluate('services.selected_nodes'))[0] === 'Checkout',
    'the row selected in the table'
  )
  await screenshot('3-table')

  // A Mermaid flowchart, and a pattern with its events.
  await notebook
    .getByRole('heading', { name: 'More layouts and looks' })
    .click()
  await runCells(6)
  const flow = notebook.locator('.graphspotlight').nth(4)
  await flow.waitFor()
  await flow.scrollIntoViewIfNeeded()
  await flow.getByRole('combobox', { name: 'Find a node' }).fill('Paid?')
  await page.keyboard.press('Enter')
  await waitFor(
    async () => (await evaluate('flow.selected_nodes'))[0] === 'paid',
    'the node of the flowchart in Python'
  )
  await screenshot('8-mermaid')
  const money = notebook.locator('.graphspotlight').nth(5)
  await money.waitFor()
  await money.scrollIntoViewIfNeeded()
  await money.getByRole('button', { name: 'Find pattern' }).click()
  await money.getByRole('button', { name: 'Triangles' }).click()
  await money.getByText('Bo, Ada, Cem').click()
  await money.getByText('Place 1 of 2').waitFor()
  await screenshot('9-events')

  // The map and the view in space share the selection with Python, too.
  await notebook.getByRole('heading', { name: 'On a map and in space' }).click()
  await runCells(3)
  const world = notebook.locator('.graphspotlight').nth(6)
  await world.waitFor()
  await world.scrollIntoViewIfNeeded()
  await world.getByRole('combobox', { name: 'Find a node' }).fill('Nairobi')
  await page.keyboard.press('Enter')
  await waitFor(
    async () => (await evaluate('world.selected_nodes'))[0] === 'Nairobi',
    'the place in Python'
  )
  await kernel('world.save_image("world.png")')
  await waitFor(async () => {
    const file = await readFile(path.join(folder, 'world.png'), 'latin1')
    return file.slice(0, 8).includes('PNG')
  }, 'world.png')
  await screenshot('6-map')
  const space = notebook.locator('.graphspotlight').nth(7)
  await space.waitFor()
  await space.scrollIntoViewIfNeeded()
  await space.getByRole('searchbox', { name: 'Find a node' }).fill('Database')
  await page.keyboard.press('Enter')
  await waitFor(
    async () => (await evaluate('space.selected_nodes'))[0] === 'Database',
    'the node in space in Python'
  )
  await kernel('space.save_image("space.png")')
  await waitFor(async () => {
    const file = await readFile(path.join(folder, 'space.png'), 'latin1')
    return file.slice(0, 8).includes('PNG')
  }, 'space.png')
  await screenshot('7-space')
  await services.scrollIntoViewIfNeeded()

  await page.evaluate(() => {
    document.body.dataset.jpThemeLight = 'false'
  })
  await waitFor(
    async () => (await services.getAttribute('data-mode')) === 'dark',
    'the dark theme'
  )
  await screenshot('4-dark')

  // The exported page works without a server or a network.
  await waitFor(
    async () => await readFile(path.join(folder, 'characters.html')),
    'the exported page'
  )
  const offline = await browser.newContext({ offline: true })
  const exported = await offline.newPage()
  exported.on('pageerror', (error) => errors.push(error.message))
  exported.on('request', (request) => {
    if (/^https?:/.test(request.url()))
      errors.push(`The exported page requests ${request.url()}.`)
  })
  await exported.goto(`file://${path.join(folder, 'characters.html')}`)
  await exported.getByText('78 nodes').waitFor()

  assert.deepEqual(errors, [])
  console.log('The notebook works in JupyterLab.')

  async function screenshot(name) {
    if (!screenshots) return
    await sleep(500)
    await page.screenshot({ path: path.join(screenshots, `${name}.png`) })
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0]
  if (screenshots)
    await page?.screenshot({ path: path.join(screenshots, 'failure.png') })
  console.error(log.split('\n').slice(-15).join('\n'))
  throw error
} finally {
  await browser?.close()
  server.kill()
  await new Promise((resolve) => server.once('exit', resolve))
  await rm(folder, { recursive: true, force: true })
}

async function waitFor(check, name) {
  const end = Date.now() + 20_000
  let last
  while (Date.now() < end) {
    try {
      if (await check()) return
    } catch (error) {
      last = error
    }
    await sleep(200)
  }
  throw new Error(`Waited too long for ${name}.`, { cause: last })
}
