import { expect, test, type Page } from '@playwright/test'

interface DemoState {
  readonly query:
    | { readonly mode: 'instant'; readonly at: string }
    | { readonly mode: 'range'; readonly from: string; readonly to: string }
  readonly undated: 'hide' | 'show'
  readonly visibleNodeIds: readonly string[]
  readonly visibleEdgeIds: readonly string[]
}

const url = '/vanilla/temporal-infrastructure/'

async function state(page: Page): Promise<DemoState> {
  return JSON.parse(
    await page.locator('#state').evaluate((element) => element.textContent!)
  ) as DemoState
}

/** Centroid of exact-colour pixels on the graph canvas, or null. */
async function centroid(page: Page, rgb: readonly [number, number, number]) {
  return page
    .locator('#graph canvas')
    .first()
    .evaluate((element, rgb) => {
      const canvas = element as HTMLCanvasElement
      const { data } = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height)
      let count = 0,
        x = 0,
        y = 0
      for (let i = 0; i < data.length; i += 4)
        if (
          data[i] === rgb[0] &&
          data[i + 1] === rgb[1] &&
          data[i + 2] === rgb[2]
        ) {
          count++
          x += (i / 4) % canvas.width
          y += Math.floor(i / 4 / canvas.width)
        }
      const ratio = canvas.width / canvas.clientWidth
      return count === 0
        ? null
        : { count, x: x / count / ratio, y: y / count / ratio }
    }, rgb)
}

const pop = [37, 99, 235] as const
const datacentre = [124, 58, 237] as const
const selectionStroke = [245, 158, 11] as const

/** Playwright's fill() rejects datetime-local values with seconds. */
async function setDateTime(page: Page, label: string, value: string) {
  const input = page.getByLabel(label)
  await input.evaluate((element, value) => {
    const field = element as HTMLInputElement
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  // Chromium drops zero seconds from the normalised value.
  await expect(input).toHaveValue(value.replace(/:00$/, ''))
}

async function applyMoment(page: Page, value: string) {
  await setDateTime(page, 'Moment (UTC)', value)
  await page.getByRole('button', { name: 'Apply' }).click()
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto(url)
  await expect(page.locator('#counts')).toHaveText(
    '9 of 13 sites and 9 of 17 links at 2023-08-14 13:20 UTC. Hidden: 2 sites outside this time, 3 links outside this time, 2 sites without a usable date, 3 links without a usable date, 2 links whose endpoint is hidden.'
  )
  await expect.poll(() => centroid(page, pop)).not.toBeNull()
  ;(page as Page & { __errors?: string[] }).__errors = errors
})

test.afterEach(({ page }) => {
  expect((page as Page & { __errors?: string[] }).__errors).toEqual([])
})

test('lists data issues and uses half-open hand-over boundaries', async ({
  page
}) => {
  await expect(page.locator('#issues li')).toHaveCount(6)
  await expect(page.locator('#issues')).toContainText(
    'Site Cabinet X9: local time without time zone (validFrom)'
  )
  await expect(page.locator('#issues')).toContainText(
    'Link POP North – Cabinet A1: shortened to its endpoints’ lifetime'
  )

  await applyMoment(page, '2022-03-15T05:59:59')
  let current = await state(page)
  expect(current.query).toEqual({
    mode: 'instant',
    at: '2022-03-15T05:59:59.000Z'
  })
  expect(current.visibleNodeIds).toContain('cab-a1')
  expect(current.visibleNodeIds).not.toContain('cab-a2')
  expect(current.visibleEdgeIds).toContain('north-a1')

  await applyMoment(page, '2022-03-15T06:00:00')
  current = await state(page)
  expect(current.visibleNodeIds).not.toContain('cab-a1')
  expect(current.visibleNodeIds).toContain('cab-a2')
  expect(current.visibleEdgeIds).toEqual(expect.arrayContaining(['north-a2']))
  expect(current.visibleEdgeIds).not.toContain('north-a1')
  await expect(page.locator('#events li.current')).toHaveText(
    /Cabinet A1 replaced by A2/
  )
})

test('scrubbing keeps camera, positions and a hidden selection', async ({
  page
}) => {
  await page.getByLabel('Select a site or link').selectOption({
    label: 'Site · Cabinet C1'
  })
  await expect(page.locator('#selection')).toHaveAttribute(
    'data-visible',
    'true'
  )
  await expect.poll(() => centroid(page, selectionStroke)).not.toBeNull()
  const popsBefore = await centroid(page, pop)

  const scrub = page.getByRole('slider', { name: 'Scrub moment' })
  await scrub.focus()
  await page.keyboard.press('End')
  await expect
    .poll(async () => (await state(page)).query)
    .toEqual({ mode: 'instant', at: '2025-12-31T00:00:00.000Z' })
  await expect(page.locator('#selection')).toHaveAttribute(
    'data-visible',
    'false'
  )
  await expect(page.locator('#selection')).toContainText(
    'Hidden at this time; it stays selected'
  )
  await expect.poll(() => centroid(page, selectionStroke)).toBeNull()
  // The three POPs exist in both moments: same pixels, so neither camera nor
  // positions moved while the membership changed.
  expect(await centroid(page, pop)).toEqual(popsBefore)
  expect(await centroid(page, datacentre)).not.toBeNull() // Data centre East

  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.locator('#selection')).toHaveAttribute(
    'data-visible',
    'true'
  )
  await expect.poll(() => centroid(page, selectionStroke)).not.toBeNull()
  expect(await centroid(page, pop)).toEqual(popsBefore)
})

test('keyboard steps by day and month, events step without playback', async ({
  page
}) => {
  const scrub = page.getByRole('slider', { name: 'Scrub moment' })
  await scrub.focus()
  await page.keyboard.press('Home')
  await expect
    .poll(async () => (await state(page)).query)
    .toEqual({ mode: 'instant', at: '2018-01-01T00:00:00.000Z' })
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(async () => (await state(page)).query)
    .toEqual({ mode: 'instant', at: '2018-01-02T00:00:00.000Z' })
  await page.keyboard.press('PageUp')
  await expect
    .poll(async () => (await state(page)).query)
    .toEqual({ mode: 'instant', at: '2018-02-01T00:00:00.000Z' })
  await expect(scrub).toHaveAttribute('aria-valuetext', '2018-02-01 00:00 UTC')

  await page.getByRole('button', { name: 'Reset' }).click()
  await page.getByRole('button', { name: 'Next event' }).click()
  expect((await state(page)).query).toEqual({
    mode: 'instant',
    at: '2024-01-01T00:00:00.000Z'
  })
  expect((await state(page)).visibleNodeIds).not.toContain('cab-c1')
  await page.getByRole('button', { name: 'Previous event' }).click()
  expect((await state(page)).query).toEqual({
    mode: 'instant',
    at: '2023-08-14T13:20:00.000Z'
  })
  await page
    .getByRole('button', { name: /Data centre East online/ })
    .press('Enter')
  expect((await state(page)).visibleNodeIds).toContain('dc-east')
})

test('a burst of scrub input commits at most one view per frame', async ({
  page
}) => {
  const graph = page.locator('#graph')
  const before = Number(await graph.getAttribute('data-view-updates'))
  await page.evaluate(() => {
    const slider = document.querySelector<HTMLInputElement>('#scrub')!
    const start = Date.UTC(2019, 0, 1)
    for (let step = 0; step < 60; step++) {
      slider.value = String(start + step * 86_400_000)
      slider.dispatchEvent(new Event('input'))
    }
  })
  await expect
    .poll(async () => (await state(page)).query)
    .toEqual({ mode: 'instant', at: '2019-03-01T00:00:00.000Z' })
  const updates = Number(await graph.getAttribute('data-view-updates'))
  expect(updates - before).toBe(1)
  await expect(graph).toHaveAttribute('data-scrub-inputs', '60')
})

test('ranges, undated items and the canvas pick follow the contract', async ({
  page
}) => {
  await page.getByLabel('Show items without a usable date').check()
  await expect(page.locator('#counts')).toContainText(
    '11 of 13 sites and 12 of 17 links'
  )
  await page.getByLabel('Show items without a usable date').uncheck()

  await page.getByLabel('Overlapping a range').check()
  await setDateTime(page, 'From (UTC, inclusive)', '2024-01-01T00:00:00')
  await setDateTime(page, 'To (UTC, exclusive)', '2024-06-01T00:00:00')
  await page.getByRole('button', { name: 'Apply' }).click()
  let current = await state(page)
  expect(current.query).toEqual({
    mode: 'range',
    from: '2024-01-01T00:00:00.000Z',
    to: '2024-06-01T00:00:00.000Z'
  })
  // C1 ends exactly at the range start, so it does not overlap.
  expect(current.visibleNodeIds).not.toContain('cab-c1')
  await setDateTime(page, 'To (UTC, exclusive)', '2023-06-01T00:00:00')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByRole('alert')).toContainText('Range end must be after')
  current = await state(page)
  expect(current.query).toMatchObject({ to: '2024-06-01T00:00:00.000Z' })

  await page.getByRole('button', { name: 'Reset' }).click()
  const square = await centroid(page, datacentre)
  expect(square).not.toBeNull()
  await page
    .locator('#graph canvas')
    .first()
    .click({ position: { x: square!.x, y: square!.y } })
  await expect(page.locator('#selection')).toContainText('Data centre West')
})

test('saved views restore time, selection and reject broken JSON', async ({
  page
}) => {
  await page.getByLabel('Select a site or link').selectOption({
    label: 'Site · Cabinet D1'
  })
  await applyMoment(page, '2024-02-29T12:00:00')
  const saved = await state(page)
  await page.getByRole('button', { name: 'Save view' }).click()
  const json = await page.getByLabel('Saved view JSON').inputValue()
  expect(JSON.parse(json).filters[0]).toEqual({
    id: 'time-nodes',
    codecId: 'example.temporal-window.v1',
    enabled: true,
    config: {
      version: 1,
      mode: 'instant',
      at: '2024-02-29T12:00:00.000Z',
      undated: 'hide'
    }
  })

  await page.getByLabel('Select a site or link').selectOption('')
  await applyMoment(page, '2019-01-01T00:00:00')
  await page.getByRole('button', { name: 'Restore view' }).click()
  await expect(page.locator('#saved-status')).toHaveAttribute(
    'data-state',
    'ok'
  )
  expect(await state(page)).toEqual(saved)
  await expect(page.getByLabel('Select a site or link')).toHaveValue(
    'node:cab-d1'
  )

  const before = await state(page)
  await page
    .getByLabel('Saved view JSON')
    .fill(json.replaceAll('2024-02-29T12:00:00.000Z', '2024-02-29T12:00'))
  await page.getByRole('button', { name: 'Restore view' }).click()
  await expect(page.locator('#saved-status')).toHaveAttribute(
    'data-state',
    'error'
  )
  await expect(page.locator('#saved-status')).toContainText(
    'The current view is unchanged.'
  )
  expect(await state(page)).toEqual(before)
})

test('fits a 390 px wide phone without horizontal scrolling', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => centroid(page, pop)).not.toBeNull()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await expect(page.getByRole('slider', { name: 'Scrub moment' })).toBeVisible()
})
