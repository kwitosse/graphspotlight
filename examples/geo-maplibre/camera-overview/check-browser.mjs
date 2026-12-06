/* global document, window, PageTransitionEvent */
import assert from 'node:assert/strict'
import { URL } from 'node:url'
import { chromium, expect } from '@playwright/test'

const originalIds = ['north', 'harbor', 'west', 'east']

export async function verifyCameraOverview(origin, base) {
  const browser = await chromium.launch({
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader']
  })
  try {
    for (const [width, height] of [
      [1100, 820],
      [390, 480],
      [320, 400]
    ]) {
      const touch = width < 600
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: touch,
        deviceScaleFactor: touch ? 2 : 1
      })
      try {
        await probe(page, origin, base, touch)
      } finally {
        await page.close()
      }
    }
  } finally {
    await browser.close()
  }
}

async function probe(page, origin, base, touch) {
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) {
      requests.push(url.pathname)
      return route.continue()
    }
    errors.push(url.href)
    return route.abort()
  })

  const native = page.locator('.maplibregl-canvas')
  const graph = page.locator('canvas[data-graphora-renderer]')
  const stage = page.locator('#stage')
  const camera = page.locator('#camera')
  const world = page.locator('#world')
  const outline = page.locator('#world-viewport')
  const rectangles = outline.locator('.view-rectangle')
  const locations = page.locator('#world-locations [data-source]')
  const note = page.locator('#overview-note')
  const presentation = page.locator('#presentation')
  const credit = page.locator('#credit')
  const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true })
  const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true })
  const topology = page.getByRole('button', { name: 'Show topology' })
  const back = page.getByRole('button', { name: 'Return to map' })
  const activate = (button) => (touch ? button.tap() : button.click())

  await page.goto(origin + base)
  await expect(outline).toHaveAttribute('data-coverage', 'split')
  await expect(rectangles).toHaveCount(2)
  await expect(note).toHaveText('Viewport crosses the date line.')
  await expect(presentation).toHaveText(
    /^Geographic map · [1-9]\d* display clusters?$/
  )
  await expect(credit).toHaveText('Synthetic date-line survey')
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText(
    'Synthetic date-line survey'
  )
  await expect(graph).toHaveCount(1)
  assert.deepEqual(await sourceIds(locations), originalIds)
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    )
  )
  await verifyFrameWidth(native, rectangles, 3)

  const initialCamera = await camera.textContent()
  const startWidth = await extentWidth(rectangles)
  await activate(world)
  await expect(camera).toHaveText(initialCamera)
  await activate(zoomIn)
  await expect(camera).toContainText('Zoom 4.00')
  await expect(camera).not.toContainText('Moving')
  await expect
    .poll(() => extentWidth(rectangles))
    .toBeLessThan(startWidth * 0.51)
  await verifyFrameWidth(native, rectangles, 4)
  assert.deepEqual(await sourceIds(locations), originalIds)

  if (touch) {
    await native.press('ArrowRight')
  } else {
    const box = await native.boundingBox()
    await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.55)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.55, {
      steps: 12
    })
    await page.mouse.up()
  }
  await expect
    .poll(async () =>
      Number((await camera.textContent()).match(/Center ([\d.-]+)/)[1])
    )
    .toBeLessThan(0)
  await expect(camera).not.toContainText('Moving')

  const panned = await camera.textContent()
  const nativeWidth = (await native.boundingBox()).width
  const normalized = await extentWidth(rectangles)
  await world.evaluate((element) => {
    element.style.width = '185px'
  })
  await expect(camera).toHaveText(panned)
  assert.equal(await extentWidth(rectangles), normalized)
  assert.ok(Math.abs((await world.boundingBox()).width - 185) < 1)
  await stage.evaluate((element, width) => {
    element.style.width = Math.floor(width * 0.74) + 'px'
  }, nativeWidth)
  await expect
    .poll(() => extentWidth(rectangles))
    .toBeLessThan(normalized * 0.76)
  await expect(camera).toHaveText(panned)
  await verifyFrameWidth(native, rectangles, 4)
  await stage.evaluate((element) => {
    element.style.width = ''
  })
  await expect.poll(() => extentWidth(rectangles)).toBeCloseTo(normalized, 7)
  await world.evaluate((element) => {
    element.style.width = ''
  })
  const footprintStyles = () =>
    rectangles.evaluateAll((items) =>
      items.map((item) => item.getAttribute('style'))
    )
  const pannedFootprint = await footprintStyles()
  const scrollPosition = () => page.evaluate(() => window.scrollY)
  const scrollToBottom = () =>
    page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    )

  await topology.focus()
  const beforeTopology = await scrollPosition()
  if (touch) assert.equal(await viewportHeight(back), 0)
  await page.keyboard.press('Enter')
  await expect(presentation).toHaveText('Topology graph.')
  await expect(note).toHaveText('Overview paused in topology view.')
  await expect(rectangles).toHaveCount(0)
  await expect(native).toBeHidden()
  await expect(graph).toBeVisible()
  await expect(credit).toBeVisible()
  await expect(back).toBeFocused()
  await expect.poll(() => viewportHeight(back)).toBeGreaterThan(30)
  if (touch) {
    await scrollToBottom()
    assert.equal(await viewportHeight(native), 0)
  } else {
    assert.equal(await scrollPosition(), beforeTopology)
  }
  await page.keyboard.press('Enter')
  await expect(native).toBeFocused()
  await expect.poll(() => viewportHeight(native)).toBeGreaterThan(200)
  if (touch) await expect(native).toHaveCSS('outline-offset', '-3px')
  await expect(camera).toHaveText(panned)
  await verifyFrameWidth(native, rectangles, 4)
  assert.deepEqual(await footprintStyles(), pannedFootprint)
  if (!touch) assert.equal(await scrollPosition(), beforeTopology)

  await activate(topology)
  await expect(native).toBeHidden()
  await expect(back).toBeFocused()
  await expect.poll(() => viewportHeight(back)).toBeGreaterThan(30)
  if (touch) {
    await scrollToBottom()
    assert.equal(await viewportHeight(native), 0)
  }
  await activate(back)
  await expect(native).toBeFocused()
  await expect.poll(() => viewportHeight(native)).toBeGreaterThan(200)
  await expect(camera).toHaveText(panned)
  await verifyFrameWidth(native, rectangles, 4)
  assert.deepEqual(await footprintStyles(), pannedFootprint)

  if (page.viewportSize().width === 390) {
    await back.evaluate((element) => {
      element.scrollIntoView({ block: 'nearest' })
      window.scrollBy(0, 1)
    })
    const beforeVisibleReturn = await scrollPosition()
    assert.ok(beforeVisibleReturn > 0)
    assert.ok((await viewportHeight(native)) > 0)
    await back.tap()
    await expect(native).toBeFocused()
    assert.equal(await scrollPosition(), beforeVisibleReturn)
    await expect(camera).toHaveText(panned)
  }

  if (!touch) {
    for (const zoom of [3, 2, 1, 0]) {
      await zoomOut.click()
      await expect(camera).toContainText('Zoom ' + zoom.toFixed(2))
      await expect(camera).not.toContainText('Moving')
    }
    await expect(outline).toHaveAttribute('data-coverage', 'world')
    await expect(rectangles).toHaveCount(1)
    await expect(note).toHaveText('Viewport covers every longitude.')
    await verifyFrameWidth(native, rectangles, 0)
  }

  assert.deepEqual(await sourceIds(locations), originalIds)
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true })
    )
  )
  await expect(native).toBeVisible()
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
  )
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(rectangles).toHaveCount(0)
  await expect(back).toBeDisabled()
  assert.ok(
    requests.some((path) =>
      path.startsWith(base + 'assets/maplibre-gl-worker-')
    )
  )
  assert.deepEqual(errors, [])
}

async function viewportHeight(locator) {
  return locator.evaluate((element) => {
    const { top, bottom, left, right } = element.getBoundingClientRect()
    const { clientHeight, clientWidth } = document.documentElement
    if (right <= 0 || left >= clientWidth) return 0
    return Math.max(0, Math.min(bottom, clientHeight) - Math.max(top, 0))
  })
}

async function sourceIds(locations) {
  return locations.evaluateAll((items) =>
    items.map((item) => item.dataset.source)
  )
}

async function extentWidth(rectangles) {
  return rectangles.evaluateAll((items) =>
    items.reduce(
      (sum, item) => sum + Number.parseFloat(item.style.width) / 100,
      0
    )
  )
}

async function verifyFrameWidth(native, rectangles, zoom) {
  const box = await native.boundingBox()
  const expected = Math.min(1, box.width / (512 * 2 ** zoom))
  await expect.poll(() => extentWidth(rectangles)).toBeCloseTo(expected, 2)
}
