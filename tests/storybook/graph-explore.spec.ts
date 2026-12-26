import { devices, expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    // A missing favicon of the test server is not an error of the story.
    if (message.type() === 'error' && !message.location().url.endsWith('.ico'))
      errors.push(message.text())
  })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}
/** The first layout frames the graph, so wait until its picture stands still. */
const settled = async (page: Page, name: string) => {
  const canvas = page.getByRole('group', { name }).locator('canvas').first()
  let before = ''
  await expect(async () => {
    const { image, isEmpty } = await canvas.evaluate(
      (element: HTMLCanvasElement) => {
        const { width, height } = element
        const { data } = element
          .getContext('2d')!
          .getImageData(0, 0, width, height)
        // Nodes are blue. An empty graph shows only its background.
        const isBlue = (_: number, at: number) =>
          at % 4 === 0 && data[at]! < 100 && data[at + 2]! > 220
        return { image: element.toDataURL(), isEmpty: !data.some(isBlue) }
      }
    )
    const isSame = image === before
    before = image
    expect(isSame && !isEmpty).toBe(true)
  }).toPass({ intervals: [100] })
}
const details = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true })
/** Without motion, a chosen node is in the middle at once. */
const middleOf = async (page: Page, name: string) => {
  const box = (await page.getByRole('group', { name }).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test('searches, inspects and filters by keyboard', async ({ page }) => {
  const errors = await open(page, 'explore')
  const search = page.getByRole('combobox', { name: 'Search' })
  await search.fill('or')
  const results = page.getByRole('search').getByRole('option')
  await expect(results).toHaveText(['Orders', 'Reports'])
  await search.press('ArrowDown')
  await expect(results.nth(1)).toHaveAttribute('aria-selected', 'true')
  await search.press('ArrowUp')
  await search.press('Enter')
  const orders = details(page, 'Orders')
  await expect(orders).toContainText('Requests per minute')
  await expect(orders).toContainText('Connected to (4)')

  await page.getByRole('button', { name: 'Filter' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('checkbox', { name: 'Data 2' }).press('Space')
  await expect(orders).toContainText('Connected to (3)')
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('button', { name: 'Filter, 1 off' })
  ).toBeFocused()

  await search.fill('event')
  await expect(results).toHaveText(['Event loghidden'])
  await search.press('Escape')
  await expect(search).toHaveValue('')

  await orders.getByRole('button', { name: 'Payments' }).press('Enter')
  const payments = details(page, 'Payments')
  await expect(payments).toBeFocused()
  await payments.press('Escape')
  await expect(payments).toBeHidden()
  expect(errors).toEqual([])
})

test('opens the menu with the mouse and with Shift+F10', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await open(page, 'explore')
  await settled(page, 'Services of a shop')
  const search = page.getByRole('combobox', { name: 'Search' })
  await search.fill('orders')
  await search.press('Enter')
  const { x, y } = await middleOf(page, 'Services of a shop')
  const call = page.getByRole('menuitem', { name: 'Call Chidi' })
  await expect(details(page, 'Orders')).toBeVisible()
  await page.mouse.click(x, y, { button: 'right' })
  await expect(call).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(call).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Calling Chidi about Orders')).toBeVisible()

  // The keyboard reaches the selected node through the list of all items.
  const list = page.getByRole('listbox', { name: 'Nodes and edges' })
  await list.focus()
  await page.keyboard.press('Shift+F10')
  await expect(page.getByRole('menu', { name: 'Orders' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(list).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, userAgent, deviceScaleFactor } = devices['iPhone 13']
  test.use({
    viewport,
    userAgent,
    deviceScaleFactor,
    // Firefox has no mobile mode.
    isMobile: ({ browserName }, use) => use(browserName !== 'firefox'),
    hasTouch: true
  })

  test('keeps the details below the graph and opens the menu on a long press', async ({
    page,
    browserName
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'explore')
    await settled(page, 'Services of a shop')
    await page.getByRole('combobox', { name: 'Search' }).fill('orders')
    await page.getByRole('search').getByRole('option').first().tap()
    const graph = page.getByRole('group', { name: 'Services of a shop' })
    const panel = details(page, 'Orders')
    await expect(panel).toBeVisible()
    const area = (await graph.boundingBox())!
    const box = (await panel.boundingBox())!
    expect(box.y).toBeGreaterThan(area.y + area.height / 2)
    expect(box.width).toBeGreaterThan(area.width - 40)

    // Real touches need the Chromium DevTools protocol.
    if (browserName !== 'chromium') return
    const { x, y } = await middleOf(page, 'Services of a shop')
    const session = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchEnd') =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchStart' ? [{ x, y }] : []
      })
    const menu = page.getByRole('menu', { name: 'Orders' })
    await touch('touchStart')
    await expect(menu).toBeVisible()
    // Lifting the finger neither closes the menu nor moves the graph.
    await touch('touchEnd')
    const entry = menu.getByRole('menuitem').first()
    expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await entry.tap()
    await expect(menu).toHaveCount(0)
    await expect(panel).toBeVisible()
  })
})

test('adapts the texts, the content and the start of the filter', async ({
  page
}) => {
  const errors = await open(page, 'customize-explore')
  await expect(
    page.getByRole('button', { name: 'Auswahl, 1 aus' })
  ).toBeVisible()
  const search = page.getByRole('combobox', { name: 'Gemüse suchen' }).first()
  // Written without the accent.
  await search.fill('mohre')
  await search.press('Enter')
  const plant = details(page, 'Möhre')
  await expect(plant).toContainText('Daucus carota')
  await expect(plant).toContainText('Nachbarn (3)')
  await expect(page.getByLabel('Shown item')).toHaveText('Möhre')
  await page.getByRole('button', { name: 'Auswahl, 1 aus' }).click()
  await page.getByRole('checkbox', { name: 'Schlecht 2' }).check()
  await expect(page.getByLabel('Saved filter')).toHaveText('{}')
  // The second garden has its parts next to the graph.
  const beside = page.getByRole('complementary')
  await beside.getByRole('combobox').fill('kohl')
  await beside.getByRole('combobox').press('Enter')
  await expect(beside.getByRole('region', { name: 'Kohl' })).toBeVisible()
  expect(errors).toEqual([])
})

test('works without React, next to the graph', async ({ page }) => {
  const errors = await open(page, 'explore-without-react')
  const search = page.getByRole('combobox', { name: 'Search' })
  await search.fill('mar')
  await search.press('Enter')
  await expect(page.getByLabel('Trip')).toHaveText('Found node Market')
  await expect(details(page, 'Market')).toContainText('Connected to (4)')
  await page.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('checkbox', { name: 'Line 2 2' }).uncheck()
  await expect(details(page, 'Market')).toContainText('Connected to (2)')
  await page.getByRole('button', { name: 'Line 2 on or off' }).click()
  await expect(details(page, 'Market')).toContainText('Connected to (4)')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(details(page, 'Market')).toContainText('Verbindungen (4)')
  await page.getByRole('button', { name: 'Find a stop' }).click()
  await expect(page.getByRole('combobox', { name: 'Suchen' })).toBeFocused()
  expect(errors).toEqual([])
})
