import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from '@playwright/test'

const [baseUrl, executablePath] = process.argv.slice(2)
assert(
  baseUrl,
  'Usage: node scripts/react-html-async-content-check.mjs <url> [chromium]'
)
const browser = await chromium.launch({ executablePath })
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 740 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto(baseUrl)
  const first = page.locator('[data-graphora-html-node="0"]')
  const article = first.locator('article')
  await article.waitFor()
  const read = () => page.evaluate(() => globalThis.readReactHtmlEvidence())
  const height = async () =>
    (await read()).measured.find(({ id }) => id === '0').height
  const initial = await height()

  await article.evaluate(async (element) => {
    const image = new globalThis.Image()
    image.alt = 'Geometry probe'
    image.src =
      'data:image/svg+xml,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48"><rect width="40" height="48" fill="blue"/></svg>'
      )
    element.append(image)
    await image.decode()
  })
  const waitForHeight = (previous) =>
    page.waitForFunction(
      (value) =>
        globalThis
          .readReactHtmlEvidence()
          .measured.some(({ id, height }) => id === '0' && height > value),
      previous
    )
  await waitForHeight(initial)
  const afterImage = await height()

  await article.evaluate(async (element) => {
    const font = new globalThis.FontFace(
      'GraphoraCardGeometryProbe',
      'local("DejaVu Sans Mono")'
    )
    await font.load()
    globalThis.document.fonts.add(font)
    const title = element.querySelector('strong')
    title.style.fontFamily = font.family
    title.style.fontSize = '32px'
    await globalThis.document.fonts.ready
  })
  await waitForHeight(afterImage)
  const afterFont = await height()
  const pending = await page.evaluate(async () => {
    const read = globalThis.readReactHtmlEvidence
    const before = read()
    globalThis.document.querySelector('#patch').click()
    globalThis.document.querySelector('#destroy').click()
    await new Promise((resolve) =>
      globalThis.requestAnimationFrame(() =>
        globalThis.requestAnimationFrame(resolve)
      )
    )
    return { before, after: read() }
  })
  assert.equal(pending.after.frames, pending.before.frames)
  assert.equal(pending.after.mounted, 0)
  assert.deepEqual(pending.after.measured, [])
  assert.equal(pending.after.cardSetups, pending.after.cardCleanups)
  assert.equal(
    pending.after.graphSubscriptions,
    pending.after.graphUnsubscriptions
  )
  assert.deepEqual(errors, [])
  globalThis.console.log(
    JSON.stringify({ initial, afterImage, afterFont, pending }, null, 2)
  )
} finally {
  await browser.close()
}
