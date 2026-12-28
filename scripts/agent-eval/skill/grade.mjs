/* global document, Image */
// Builds each app and uses it in Chromium like a person would.
//   node scripts/agent-eval/skill/grade.mjs <folder> [app ...]
// Prints one line per app and saves pictures and results.json in <folder>.
import { execFile } from 'node:child_process'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, URL } from 'node:url'
import { promisify } from 'node:util'
import { tasks } from './tasks.mjs'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../../../', import.meta.url))
const { chromium } = createRequire(
  path.join(root, 'packages/export-browser/package.json')
)('playwright')
const view = { width: 1280, height: 800 }
const types = { '.html': 'text/html', '.js': 'text/javascript' }
types['.css'] = 'text/css'
types['.svg'] = 'image/svg+xml'

async function serve(folder) {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost')
    const file = path.join(folder, pathname === '/' ? 'index.html' : pathname)
    const body = await readFile(file).catch(() => undefined)
    if (!body) return response.writeHead(404).end()
    response.setHeader(
      'content-type',
      types[path.extname(file)] ?? 'text/plain'
    )
    response.end(body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

/** The painted part of the largest Canvas, and its pixels as a short text. */
const picture = (page) =>
  page.evaluate(() => {
    const canvas = [...document.querySelectorAll('canvas')].sort(
      (a, b) => b.width * b.height - a.width * a.height
    )[0]
    if (!canvas?.width || !canvas.height) return undefined
    const copy = document.createElement('canvas')
    copy.width = 320
    copy.height = Math.round((320 * canvas.height) / canvas.width)
    const context = copy.getContext('2d', { willReadFrequently: true })
    context.drawImage(canvas, 0, 0, copy.width, copy.height)
    const { data } = context.getImageData(0, 0, copy.width, copy.height)
    const colors = new Uint32Array(data.buffer)
    const at = (x, y) => colors[y * copy.width + x]
    const back = at(1, 1)
    let [left, right, top, bottom, painted] = [1, 0, 1, 0, 0]
    for (let y = 0; y < copy.height; y++)
      for (let x = 0; x < copy.width; x++)
        if (at(x, y) !== back) {
          painted++
          left = Math.min(left, x / copy.width)
          right = Math.max(right, x / copy.width)
          top = Math.min(top, y / copy.height)
          bottom = Math.max(bottom, y / copy.height)
        }
    return { left, right, top, bottom, painted, pixels: copy.toDataURL() }
  })

/** Waits until two pictures in a row are the same, and longer for an empty one. */
async function settled(page) {
  let last
  for (let turn = 0; turn < 40; turn++) {
    await sleep(250)
    const now = await picture(page)
    if (now && now.pixels === last?.pixels && (now.painted > 0 || turn > 7))
      return now
    last = now
  }
  return last
}

const text = async (page, selector) =>
  (await page.locator(selector).first().textContent({ timeout: 2000 })) ?? ''

/** Points of the view where the graph paints something, spread over the picture. */
async function paintedSpots(page, step) {
  const spots = await page.evaluate((step) => {
    const canvas = [...document.querySelectorAll('canvas')].sort(
      (a, b) => b.width * b.height - a.width * a.height
    )[0]
    const box = canvas.getBoundingClientRect()
    const copy = document.createElement('canvas')
    copy.width = Math.round(box.width)
    copy.height = Math.round(box.height)
    const context = copy.getContext('2d', { willReadFrequently: true })
    context.drawImage(canvas, 0, 0, copy.width, copy.height)
    const { data } = context.getImageData(0, 0, copy.width, copy.height)
    const colors = new Uint32Array(data.buffer)
    const at = (x, y) => colors[y * copy.width + x]
    const back = at(2, 2)
    // Cards that are elements lie over the Canvas.
    const names = document.createTreeWalker(document.body, 4)
    const found = []
    while (names.nextNode()) {
      if (!/^Person \d\d/.test(names.currentNode.data)) continue
      const card = names.currentNode.parentElement
      const { x, y, width, height } = card.getBoundingClientRect()
      const spot = { x: x + width / 2, y: y + height / 2 }
      if (document.elementFromPoint(spot.x, spot.y) === card) found.push(spot)
    }
    for (let y = 4; y < copy.height; y += step)
      for (let x = 4; x < copy.width; x += step) {
        const spot = { x: box.x + x, y: box.y + y }
        const top = document.elementFromPoint(spot.x, spot.y)
        const free = top && !top.closest('button, input, select, label')
        if (at(x, y) !== back && free) found.push(spot)
      }
    return found
  }, step)
  return spots.filter(({ x, y }) => x < view.width && y < view.height)
}

const now = (page, selector) =>
  page.evaluate(
    (selector) => document.querySelector(selector)?.textContent ?? '',
    selector
  )

/** Clicks across the graph until enough names were in the details once. */
async function findByClick(page, wanted, step, enough = wanted.length) {
  const found = new Map()
  const ends = Date.now() + 25_000
  for (const { x, y } of await paintedSpots(page, step)) {
    if (found.size >= enough || Date.now() > ends) break
    await page.mouse.click(x, y)
    const shown = await now(page, '#details')
    const name = wanted
      .filter((one) => shown.includes(one))
      .sort((a, b) => b.length - a.length)[0]
    if (name && !found.has(name)) found.set(name, { x, y, shown })
  }
  return found
}

const list = (page) =>
  page.evaluate(
    () =>
      document.querySelector('[data-graphspotlight-item-list]')?.textContent ??
      ''
  )

const checks = {
  async 'service-map'(page, check) {
    const { services } = tasks['service-map'].data['services.json']
    await settled(page)
    const names = services.map(({ name }) => name)
    const found = await findByClick(page, names, 10)
    check('a click finds services', found.size >= 10, found.size)
    const [name, spot] = [...found][0] ?? []
    const service = services.find((one) => one.name === name)
    check(
      'details show team and status',
      spot?.shown.includes(service.team) && spot.shown.includes(service.status),
      spot?.shown
    )
    const slow = services.find(
      (one) => one.status !== 'ok' && found.has(one.name)
    )
    await page.getByLabel('Only problems').check()
    await settled(page)
    const names2 = await list(page)
    check(
      'the filter hides healthy services',
      services.every(
        (one) => names2.includes(one.name) === (one.status !== 'ok')
      ),
      names2.slice(0, 200)
    )
    const at = found.get(slow.name)
    await page.mouse.click(at.x + 250, at.y + 5)
    await page.mouse.click(at.x, at.y)
    check(
      'the others stay in place',
      (await text(page, '#details')).includes(slow.name)
    )
  },
  async 'live-data'(page, check) {
    const { services } = tasks['live-data'].data['services.json']
    await settled(page)
    const found = await findByClick(
      page,
      services.map(({ name }) => name),
      10
    )
    check('a click finds services', found.size >= 10, found.size)
    const add = page.getByRole('button', { name: 'Add service' })
    await add.click()
    await add.click()
    await settled(page)
    const names = await list(page)
    check(
      'new services appear',
      names.includes('New service 1') && names.includes('New service 2')
    )
    let same = 0
    for (const [name, { x, y }] of found) {
      await page.mouse.click(x, y)
      await sleep(30)
      if ((await text(page, '#details')).includes(name)) same++
    }
    check('nodes stay in place', same === found.size, `${same}/${found.size}`)
    const light = await settled(page)
    // The background can be on any element, so look at the picture itself.
    const ground = async () => {
      const shot = (await page.screenshot()).toString('base64')
      return page.evaluate(async (shot) => {
        const image = new Image()
        image.src = `data:image/png;base64,${shot}`
        await image.decode()
        const copy = document.createElement('canvas')
        copy.width = copy.height = 40
        const context = copy.getContext('2d')
        context.drawImage(image, 0, 0, 40, 40)
        const { data } = context.getImageData(0, 0, 40, 40)
        return Math.round(data.reduce((sum, value) => sum + value) / 6400)
      }, shot)
    }
    await page.screenshot({ path: `${page.app}-light.png` })
    const before = await ground()
    await page.getByRole('button', { name: /dark mode/i }).click()
    const dark = await settled(page)
    check('the graph turns dark', dark.pixels !== light.pixels)
    const after = await ground()
    check(
      'the page turns dark',
      before > 190 && after < 150,
      `${before} → ${after}`
    )
  },
  async network(page, check) {
    const { machines } = tasks.network.data['network.json']
    const all = await settled(page)
    const inside =
      all.left > 0 && all.right < 0.997 && all.top > 0 && all.bottom < 0.995
    const share = Math.max(all.right - all.left, all.bottom - all.top)
    check('the network fits the view', inside && share > 0.6, {
      ...all,
      pixels: undefined
    })
    const found = await findByClick(
      page,
      machines.map(({ host }) => host),
      5,
      15
    )
    check('a click finds machines', found.size >= 15, found.size)
    const [host, spot] = [...found][0] ?? []
    const machine = machines.find((one) => one.host === host)
    check('details show the room', spot?.shown.includes(machine.room))
    await page.mouse.move(3, 3)
    const rest = await settled(page)
    await page.mouse.move(spot.x, spot.y)
    await page.mouse.move(spot.x + 1, spot.y)
    const hover = await settled(page)
    await page.screenshot({ path: `${page.app}-hover.png` })
    check('hovering changes the picture', hover.pixels !== rest.pixels)
    await page.mouse.move(3, 3)
    await page.locator('select#room').selectOption({ label: 'Room 3' })
    const room = await settled(page)
    check('one room paints less', room.painted < rest.painted * 0.7, [
      room.painted,
      rest.painted
    ])
    await page.screenshot({ path: `${page.app}-room.png` })
    check(
      'there is a legend',
      (await page.locator('body').innerText()).includes('Room 8')
    )
  },
  async 'org-chart'(page, check) {
    const count = async () => Number((await text(page, '#count')).trim())
    await settled(page)
    check('31 people at the start', (await count()) === 31, await count())
    // Cards can be drawn or be elements, so look for a click that hides people.
    let hit
    for (const spot of (await paintedSpots(page, 12)).slice(0, 600)) {
      await page.mouse.click(spot.x, spot.y)
      if ((await count()) < 31) {
        hit = spot
        break
      }
    }
    check('a click hides the people below', Boolean(hit), hit)
    if (!hit) return
    await settled(page)
    const hidden = await count()
    await page.screenshot({ path: `${page.app}-closed.png` })
    // The card can have moved, so try the same place first and then the others.
    let open = hidden
    const others = await paintedSpots(page, 12)
    for (const spot of [hit, ...others].slice(0, 600)) {
      await page.mouse.click(spot.x, spot.y)
      open = await count()
      if (open > hidden) break
    }
    check('a second click shows them', open > hidden, `${hidden} → ${open}`)
    await settled(page)
  }
}

const [folder, ...only] = process.argv.slice(2)
const apps = (await readdir(folder)).filter(
  (name) =>
    tasks[name.replace(/-\d+$/, '')] &&
    /-\d+$/.test(name) &&
    (only.length === 0 || only.includes(name))
)
const browser = await chromium.launch({
  executablePath: process.env.GRAPHORA_CHROMIUM
})
const results = {}

async function grade(name) {
  const app = path.resolve(folder, name)
  const found = []
  const check = (title, passed, seen) =>
    found.push({ title, passed: Boolean(passed), seen })
  results[name] = found
  const built = await execute('npm', ['run', 'build'], { cwd: app }).then(
    () => true,
    (error) => String(error.stdout).slice(-1500)
  )
  check('builds', built === true, built)
  if (built !== true) return
  const server = await serve(path.join(app, 'dist'))
  const page = await browser.newPage({ viewport: view })
  page.app = app
  const messages = []
  page.on('console', (message) => {
    if (
      ['error', 'warning'].includes(message.type()) &&
      !message.location().url.endsWith('.ico')
    )
      messages.push(message.text())
  })
  page.on('pageerror', (error) => messages.push(String(error)))
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await settled(page)
    await page.screenshot({ path: `${app}-start.png` })
    await checks[name.replace(/-\d+$/, '')](page, check)
    check('no console messages', messages.length === 0, messages)
  } catch (error) {
    check('the checks finish', false, String(error))
  } finally {
    await page.screenshot({ path: `${app}-end.png` })
    await page.close()
    server.close()
  }
}

// Two at a time, so that the pages do not slow each other down.
const queue = [...apps]
await Promise.all(
  [1, 2].map(async () => {
    for (let name; (name = queue.shift());) {
      await grade(name)
      const failed = results[name].filter(({ passed }) => !passed)
      process.stdout.write(
        `${failed.length ? 'FAIL' : 'pass'} ${name} ${failed.map(({ title, seen }) => `${title}: ${JSON.stringify(seen)}`).join('; ')}\n`
      )
    }
  })
)
await browser.close()
await writeFile(
  path.join(folder, 'results.json'),
  JSON.stringify(results, null, 2) + '\n'
)
