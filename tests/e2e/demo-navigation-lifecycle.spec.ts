import { expect, test, type Page } from '@playwright/test'

// Observe browser-owned registrations only. No engine is created or accessed by
// the probe, and no page lifecycle event is synthesized or cancelled.
async function observeOwnership(page: Page) {
  await page.addInitScript(() => {
    type Registration = {
      target: EventTarget
      type: string
      callback: EventListenerOrEventListenerObject
      capture: boolean
      signal?: AbortSignal
    }
    const registrations: Registration[] = []
    const media = new WeakSet<EventTarget>()
    const add = EventTarget.prototype.addEventListener
    const remove = EventTarget.prototype.removeEventListener
    const nativeMedia = window.matchMedia.bind(window)
    window.matchMedia = (query) => {
      const result = nativeMedia(query)
      if (query === '(prefers-color-scheme: dark)') media.add(result)
      return result
    }
    EventTarget.prototype.addEventListener = function (
      type,
      callback,
      options
    ) {
      const capture =
        typeof options === 'boolean' ? options : Boolean(options?.capture)
      if (
        callback &&
        ['wheel', 'pointerdown', 'change'].includes(type) &&
        !registrations.some(
          (item) =>
            item.target === this &&
            item.type === type &&
            item.callback === callback &&
            item.capture === capture &&
            !item.signal?.aborted
        )
      )
        registrations.push({
          target: this,
          type,
          callback,
          capture,
          signal: typeof options === 'object' ? options.signal : undefined
        })
      return add.call(this, type, callback, options)
    }
    EventTarget.prototype.removeEventListener = function (
      type,
      callback,
      options
    ) {
      const capture =
        typeof options === 'boolean' ? options : Boolean(options?.capture)
      const index = registrations.findIndex(
        (item) =>
          item.target === this &&
          item.type === type &&
          item.callback === callback &&
          item.capture === capture
      )
      if (index >= 0) registrations.splice(index, 1)
      return remove.call(this, type, callback, options)
    }
    const observed = new Map<ResizeObserver, Set<Element>>()
    const nativeObserve = ResizeObserver.prototype.observe
    const nativeUnobserve = ResizeObserver.prototype.unobserve
    const nativeDisconnect = ResizeObserver.prototype.disconnect
    ResizeObserver.prototype.observe = function (target, options) {
      if (!observed.has(this)) observed.set(this, new Set())
      observed.get(this)!.add(target)
      return nativeObserve.call(this, target, options)
    }
    ResizeObserver.prototype.unobserve = function (target) {
      observed.get(this)?.delete(target)
      return nativeUnobserve.call(this, target)
    }
    ResizeObserver.prototype.disconnect = function () {
      observed.delete(this)
      return nativeDisconnect.call(this)
    }
    let persisted = false
    add.call(window, 'pageshow', (event) => {
      persisted = (event as PageTransitionEvent).persisted
    })
    add.call(document, 'web157:sample', () => {
      const surface = document.querySelector(
        '.graph-surface, #hero-graph, #graph'
      )
      const active = registrations.filter((item) => !item.signal?.aborted)
      document.documentElement.dataset.web157Ownership = JSON.stringify({
        wheel: active.filter(
          (item) => item.target === surface && item.type === 'wheel'
        ).length,
        pointerdown: active.filter(
          (item) => item.target === surface && item.type === 'pointerdown'
        ).length,
        appearance: active.filter(
          (item) => media.has(item.target) && item.type === 'change'
        ).length,
        resize: [...observed.values()].filter((targets) =>
          surface ? targets.has(surface) : false
        ).length,
        persisted
      })
    })
  })
}

async function ownership(page: Page, kind: 'explorer' | 'playground' | 'home') {
  await expect(page.locator('canvas')).toHaveCount(1)
  await expect(page.locator('canvas')).toBeVisible()
  // GraphEngine.mount observes its container; csv-import adds one host observer.
  // React delegates pointer events at its root, so surface pointerdown is zero.
  const expected = {
    explorer: { wheel: 1, pointerdown: 0, appearance: 1, resize: 1 },
    playground: { wheel: 0, pointerdown: 0, appearance: 1, resize: 2 },
    // The hero has no camera, so nothing may listen for the wheel or a drag.
    home: { wheel: 0, pointerdown: 0, appearance: 1, resize: 1 }
  }[kind]
  const sample = await page.evaluate(() => {
    document.dispatchEvent(new Event('web157:sample'))
    return JSON.parse(document.documentElement.dataset.web157Ownership!)
  })
  expect(sample).toMatchObject(expected)
  return { url: page.url(), ...sample }
}

async function homeHero(page: Page) {
  const hero = page.locator('#hero-graph')
  await hero.scrollIntoViewIfNeeded()
  await expect(hero).toHaveAttribute('data-ready', 'true')
  return ownership(page, 'home')
}

async function catalog(page: Page) {
  // The catalog shows preview images only, so it must not keep a graph alive.
  await expect(page.locator('#examples-list')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  return { url: page.url() }
}

async function explorer(page: Page) {
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).selectOption('grid')
  const search = page.getByLabel('Find a component', { exact: true })
  await search.focus()
  await search.pressSequentially('orders')
  // Filtering changes the responsive panel height; establish the current fit
  // before checking that form keys leave the camera alone.
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  await search.focus()
  const zoom = await page.getByLabel('Zoom level').textContent()
  await search.press('ArrowLeft')
  await search.press('ArrowRight')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('orders')
  await expect(page.getByLabel('Zoom level')).toHaveText(zoom!)
  await page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Select node orders', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await page
    .getByRole('button', { name: 'Clear selection', exact: true })
    .click()
  // The public result action centers Orders. Pick the actual rendered node.
  const canvas = page.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Select node orders', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  const original = await canvas.elementHandle()
  const summary = page.locator('.example-context summary')
  await summary.click()
  await expect(page.locator('.example-context')).toHaveAttribute('open', '')
  await summary.click()
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByLabel('Path source').selectOption('storefront')
  await page.getByLabel('Path target').selectOption('postgres')
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result')).toContainText('PostgreSQL')
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  const enlarged = await page.getByLabel('Zoom level').textContent()
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  await expect(page.getByLabel('Zoom level')).not.toHaveText(enlarged!)
  await expect(search).toHaveValue('orders')
  expect(
    await canvas.evaluate((element, old) => element === old, original)
  ).toBe(true)
  await original?.dispose()
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Select node orders', exact: true })
  ).toHaveAttribute('aria-pressed', 'false')
  return ownership(page, 'explorer')
}

async function playground(page: Page) {
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  await page
    .getByRole('combobox', { name: 'Separator', exact: true })
    .selectOption('json')
  const input = page.getByLabel('Graph JSON')
  const graph = page.locator('#graph canvas')
  const before = await graph.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await input.focus()
  await input.press('ControlOrMeta+A')
  await input.pressSequentially(
    '{"nodes":[{"id":"journey"},{"id":"return"}],"edges":[{"source":"journey","target":"return"}]}'
  )
  await input.press('ArrowLeft')
  await input.press('ArrowRight')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue(
    '{"nodes":[{"id":"journey"},{"id":"return"}],"edges":[{"source":"journey","target":"return"}]}'
  )
  expect(
    await graph.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  ).toBe(before)
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 2 nodes and 1 edge.'
  )
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  return ownership(page, 'playground')
}

test('actual demo links and native history retain one usable graph owner', async ({
  page,
  browserName
}, testInfo) => {
  // Ten page visits. WebKit on Linux paints without a GPU, so each one
  // takes about three times as long there.
  if (browserName === 'webkit') test.slow()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await observeOwnership(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/react/explorer/')
  const receipts = [await explorer(page)]
  const navigation = page.getByRole('navigation', {
    name: 'Example documentation'
  })
  await page.goto('/vanilla/csv-import/index.html')
  receipts.push(await playground(page))
  await navigation.getByRole('link', { name: 'Examples', exact: true }).click()
  receipts.push(await catalog(page))
  await page
    .locator('[data-example-id="react-explorer"]')
    .getByRole('link', { name: /^Open example:/ })
    .click()
  receipts.push(await explorer(page))
  await page.goBack()
  await expect(page).toHaveURL(/\/gallery\/#examples$/)
  receipts.push(await catalog(page))
  await page.goBack()
  await expect(page).toHaveURL(/\/vanilla\/csv-import\/index.html$/)
  receipts.push(await playground(page))
  await page.goBack()
  await expect(page).toHaveURL(/\/react\/explorer\/$/)
  receipts.push(await explorer(page))
  await page.goForward()
  receipts.push(await playground(page))
  await page.goForward()
  await expect(page).toHaveURL(/\/gallery\/#examples$/)
  receipts.push(await catalog(page))
  await page.goForward()
  receipts.push(await explorer(page))
  expect(errors).toEqual([])
  await testInfo.attach('native-ownership-receipts', {
    body: JSON.stringify(receipts, null, 2),
    contentType: 'application/json'
  })
})

test('the home page hero keeps one graph owner through native history', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await observeOwnership(page)
  await page.goto('/')
  await homeHero(page)
  await page.goto('/react/explorer/')
  await explorer(page)
  await page.goBack()
  await homeHero(page)
  await page.goForward()
  await explorer(page)
})
