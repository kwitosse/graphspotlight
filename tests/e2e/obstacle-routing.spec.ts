import { expect, test, type Page } from '@playwright/test'

async function point(page: Page) {
  const state = await page.evaluate(() => window.__GRAPHORA_ROUTING__!)
  const box = (await page.locator('#graph').boundingBox())!
  return {
    ...state,
    click: { x: box.x + state.point.x, y: box.y + state.point.y }
  }
}
async function expectRoutePaint(page: Page) {
  // Hover and selection colors fade into each other.
  await expect.poll(() => routeIsPainted(page)).toBe(true)
}
function routeIsPainted(page: Page) {
  return page.evaluate(() => {
    const point = window.__GRAPHORA_ROUTING__!.point
    const canvas = document.querySelector<HTMLCanvasElement>('#graph canvas')!
    const ratio = canvas.width / canvas.clientWidth
    const pixels = canvas
      .getContext('2d')!
      .getImageData(
        Math.round(point.x * ratio) - 3,
        Math.round(point.y * ratio) - 3,
        7,
        7
      ).data
    for (let index = 0; index < pixels.length; index += 4) {
      // Base/hover blue and selected purple are the renderer's public styles.
      if (
        (pixels[index] < 70 &&
          pixels[index + 1] > 60 &&
          pixels[index + 1] < 140 &&
          pixels[index + 2] > 180) ||
        (pixels[index] > 80 &&
          pixels[index] < 150 &&
          pixels[index + 1] > 30 &&
          pixels[index + 1] < 90 &&
          pixels[index + 2] > 200)
      )
        return true
    }
    return false
  })
}

test('obstacle routes draw and pick consistently after blocker movement and drag', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/obstacle-routing/')
  const status = page.locator('#status')
  await expect(status).toHaveAttribute('data-ready', 'true')
  await expectRoutePaint(page)
  const before = await point(page)
  await page.mouse.click(before.click.x, before.click.y)
  await expect(page.locator('#selection')).toHaveText('Selected edge ab')
  await page.getByRole('button', { name: 'Move blocker onto route' }).click()
  await expect
    .poll(async () => (await point(page)).sourceVersion)
    .toBeGreaterThan(before.sourceVersion)
  await expect(status).toHaveAttribute('data-ready', 'true')
  const moved = await point(page)
  expect(moved.statuses.find((edge) => edge.key === 'cd')?.status).toBe(
    'reused'
  )
  expect(moved.statuses.find((edge) => edge.key === 'ab')?.status).toBe(
    'routed'
  )
  await expectRoutePaint(page)
  await page.mouse.click(moved.click.x, moved.click.y)
  await expect(page.locator('#selection')).toHaveText('Selected edge ab')
  const bounds = (await page.locator('#graph').boundingBox())!
  await page.mouse.move(bounds.x + moved.blocker.x, bounds.y + moved.blocker.y)
  await page.mouse.down()
  await page.mouse.move(
    bounds.x + moved.blocker.x + 45,
    bounds.y + moved.blocker.y + 60,
    { steps: 5 }
  )
  await page.mouse.up()
  await expect(status).toHaveAttribute('data-ready', 'true')
  await expect
    .poll(async () => (await point(page)).sourceVersion)
    .toBeGreaterThan(moved.sourceVersion)
  await expectRoutePaint(page)
  expect(errors).toEqual([])
})

test('measured label reports match visible text and refresh after zoom and blocker movement', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/obstacle-routing/')
  await expect(page.locator('#status')).toHaveAttribute('data-ready', 'true')
  const inspect = () =>
    page.evaluate(() => {
      const state = window.__GRAPHORA_ROUTING__!
      const canvas = document.querySelector<HTMLCanvasElement>('#graph canvas')!
      const context = canvas.getContext('2d')!
      const ratio = canvas.width / canvas.clientWidth
      const labels = state.labels.filter((label) => label.status === 'placed')
      const hasText = labels.map((label) => {
        const box = label.bounds!
        const pixels = context.getImageData(
          Math.floor(box.left * ratio),
          Math.floor(box.top * ratio),
          Math.max(1, Math.ceil((box.right - box.left) * ratio)),
          Math.max(1, Math.ceil((box.bottom - box.top) * ratio))
        ).data
        for (let index = 0; index < pixels.length; index += 4)
          if (
            pixels[index] < 100 &&
            pixels[index + 1] < 100 &&
            pixels[index + 2] < 100
          )
            return true
        return false
      })
      const overlap = labels.some((a, index) =>
        labels
          .slice(index + 1)
          .some(
            (b) =>
              a.bounds!.left < b.bounds!.right &&
              a.bounds!.right > b.bounds!.left &&
              a.bounds!.top < b.bounds!.bottom &&
              a.bounds!.bottom > b.bounds!.top
          )
      )
      return { zoom: state.zoom, labels, hasText, overlap }
    })
  const before = await inspect()
  expect(before.labels.length).toBeGreaterThanOrEqual(5)
  expect(before.hasText.every(Boolean)).toBe(true)
  expect(before.overlap).toBe(false)
  const bounds = (await page.locator('#graph').boundingBox())!
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2
  )
  await page.mouse.wheel(0, -160)
  await expect
    .poll(async () => (await inspect()).zoom)
    .toBeGreaterThan(before.zoom)
  const zoomed = await inspect()
  expect(zoomed.labels.length).toBeGreaterThanOrEqual(3)
  expect(zoomed.labels).not.toEqual(before.labels)
  expect(zoomed.hasText.every(Boolean)).toBe(true)
  expect(zoomed.overlap).toBe(false)
  await page.getByRole('button', { name: 'Move blocker onto route' }).click()
  await expect(page.locator('#status')).toHaveAttribute('data-ready', 'true')
  const moved = await inspect()
  expect(moved.labels.length).toBeGreaterThanOrEqual(3)
  expect(moved.labels).not.toEqual(zoomed.labels)
  expect(moved.overlap).toBe(false)
  expect(errors).toEqual([])
})

test('display detail changes Canvas and export while retaining exact picks and selection', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/obstacle-routing/')
  await expect(page.locator('#status')).toHaveAttribute('data-ready', 'true')
  const image = () =>
    page
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const placed = () =>
    page.evaluate(
      () =>
        window.__GRAPHORA_ROUTING__!.labels.filter(
          (label) => label.status === 'placed'
        ).length
    )
  await expect.poll(placed).toBeGreaterThan(4)
  const baseline = await image()
  await page.selectOption('#detail', 'structure-only')
  await expect.poll(placed).toBe(0)
  const reduced = await image()
  expect(reduced).not.toBe(baseline)
  let state = await point(page)
  await page.mouse.click(state.click.x, state.click.y)
  await expect(page.locator('#selection')).toHaveText('Selected edge ab')
  await expectRoutePaint(page)
  await page.mouse.move(0, 0)
  await page.selectOption('#detail', 'minimal')
  await expect
    .poll(() =>
      page.evaluate(() =>
        window
          .__GRAPHORA_ROUTING__!.labels.filter(
            (label) => label.status === 'placed'
          )
          .map((label) => label.ownerId)
      )
    )
    .toEqual(['ab'])
  state = await point(page)
  const box = (await page.locator('#graph').boundingBox())!
  await page.mouse.click(box.x + state.blocker.x, box.y + state.blocker.y)
  await expect(page.locator('#selection')).toHaveText('Selected node blocker')
  await page.mouse.move(0, 0)
  await expect
    .poll(() =>
      page.evaluate(() =>
        window
          .__GRAPHORA_ROUTING__!.labels.filter(
            (label) => label.status === 'placed'
          )
          .map((label) => label.ownerId)
      )
    )
    .toEqual(['blocker'])
  await page.selectOption('#detail', 'off')
  await expect.poll(placed).toBeGreaterThan(4)
  await page.selectOption('#detail', 'auto')
  await page.locator('#zoom').fill('0.3')
  await page.locator('#zoom').dispatchEvent('input')
  await expect.poll(placed).toBeLessThan(3)
  await page.locator('#zoom').fill('1.2')
  await page.locator('#zoom').dispatchEvent('input')
  await expect.poll(placed).toBeGreaterThan(4)
  await page.selectOption('#detail', 'structure-only')
  await expect.poll(placed).toBe(0)
  await page.click('#export')
  expect(await page.locator('#download').getAttribute('href')).toBe(
    await image()
  )
  await expect(page.locator('#selection')).toHaveText('Selected node blocker')
  expect(errors).toEqual([])
})

test('fixed bottom ports share a painted, pickable and exported route at two zoom levels', async ({
  page
}) => {
  await page.goto('/vanilla/obstacle-routing/')
  const ready = page.locator('#status')
  await expect(ready).toHaveAttribute('data-ready', 'true')
  const auto = (await point(page)).path
  await page.locator('#fixed-ports').check()
  await expect.poll(async () => (await point(page)).path).not.toEqual(auto)
  for (const zoom of [1, 0.75]) {
    await page.locator('#zoom').fill(String(zoom))
    await expect.poll(async () => (await point(page)).zoom).toBe(zoom)
    const state = await point(page)
    const [start, exit] = state.path
    const entry = state.path.at(-2)!
    const end = state.path.at(-1)!
    expect(exit.x).toBe(start.x)
    expect(exit.y).toBeGreaterThan(start.y)
    expect(entry.x).toBe(end.x)
    expect(entry.y).toBeGreaterThan(end.y)
    await expectRoutePaint(page)
    await page.mouse.click(state.click.x, state.click.y)
    await expect(page.locator('#selection')).toHaveText('Selected edge ab')
    await page.click('#export')
    const bends = state.path.slice(1, -1)
    const matches = await page
      .locator('#download-svg')
      .evaluate(async (link, bends) => {
        const text = await (
          await fetch((link as HTMLAnchorElement).href)
        ).text()
        const document = new DOMParser().parseFromString(text, 'image/svg+xml')
        return [...document.querySelectorAll('path')].some((path) => {
          const d = path.getAttribute('d') ?? ''
          const points = [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)]
          // Rounded bends pass their corner within the default radius.
          return bends.every((bend) =>
            points.some(([, x, y]) => Math.hypot(+x - bend.x, +y - bend.y) <= 8)
          )
        })
      }, bends)
    expect(matches).toBe(true)
  }
})

test('shows budget omissions for SVG without changing the selected connection', async ({
  page
}) => {
  await page.goto('/vanilla/obstacle-routing/')
  // The clock below looks for the export in the stack, which ends after ten
  // calls by default.
  await page.evaluate(() => {
    Error.stackTraceLimit = 100
  })
  await expect(page.locator('#status')).toHaveAttribute('data-ready', 'true')
  const state = await point(page)
  await page.mouse.click(state.click.x, state.click.y)
  await page.mouse.move(0, 0)
  await expect(page.locator('#selection')).toHaveText('Selected edge ab')

  const warning = page.locator('#svg-export-status')
  const capture = page.getByRole('button', { name: 'Export current view' })
  const svg = () =>
    page.locator('#download-svg').evaluate((download: HTMLAnchorElement) => {
      const text = decodeURIComponent(download.href.split(',', 2)[1])
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
      return {
        valid:
          !doc.querySelector('parsererror') &&
          doc.documentElement.localName === 'svg',
        labels: doc.querySelectorAll('text').length
      }
    })

  async function exportWithClock(step: number) {
    await page.evaluate((step) => {
      if (Object.hasOwn(performance, 'now'))
        throw new Error('Unexpected clock override.')
      const nativeNow = performance.now.bind(performance)
      let elapsed = 0
      Object.defineProperty(performance, 'now', {
        configurable: true,
        value() {
          // Chromium uses `at Type.exportSvg (...)`, WebKit uses `exportSvg@…`.
          // WebKit leaves out calls at the end of a function, so look for both.
          // Advance only the detached SVG pass, not PNG or the live renderer.
          const svgFrame = /\b(?:export|paint)Svg(?:\s*\(|@)/.test(
            new Error().stack ?? ''
          )
          return svgFrame ? (elapsed += step) : nativeNow()
        }
      })
    }, step)
    try {
      await capture.click()
    } finally {
      await page.evaluate(() => Reflect.deleteProperty(performance, 'now'))
    }
  }

  await exportWithClock(0)
  const complete = await svg()
  expect(complete.valid).toBe(true)
  expect(complete.labels).toBeGreaterThan(0)
  await expect(warning).toHaveCSS('display', 'none')
  const labels = () => page.evaluate(() => window.__GRAPHORA_ROUTING__!.labels)
  const live = await labels()
  expect(live.some(({ status }) => status === 'budget')).toBe(false)
  const eligible = live.filter(
    ({ status }) => status === 'placed' || status === 'conflict'
  ).length
  expect(eligible).toBeGreaterThan(0)

  await exportWithClock(60)
  await expect(warning).toBeVisible()
  await expect(warning).toHaveText(
    `SVG omitted ${eligible} ${eligible === 1 ? 'label' : 'labels'} after reaching the placement time limit.`
  )
  expect(await svg()).toEqual({ valid: true, labels: 0 })
  expect(await labels()).toEqual(live)
  await expect(page.locator('#selection')).toHaveText('Selected edge ab')
  expect((await point(page)).sourceVersion).toBe(state.sourceVersion)

  await page.selectOption('#detail', 'structure-only')
  await exportWithClock(60)
  expect(await svg()).toEqual({ valid: true, labels: 0 })
  await expect(warning).toHaveCSS('display', 'none')

  await page.selectOption('#detail', 'off')
  await exportWithClock(0)
  expect(await svg()).toEqual(complete)
  await expect(warning).toHaveCSS('display', 'none')
})
