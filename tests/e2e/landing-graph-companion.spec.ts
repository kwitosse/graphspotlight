import { expect, test } from '@playwright/test'

const disclosure = 'Explore sample services and connections as text'
const searchLabel = 'Find a sample service or connection'
const connections = [
  ['storefront-gateway', 'storefront', 'gateway'],
  ['gateway-checkout', 'gateway', 'checkout'],
  ['checkout-orders', 'checkout', 'orders'],
  ['checkout-inventory', 'checkout', 'inventory'],
  ['checkout-payments', 'checkout', 'payments'],
  ['orders-notify', 'orders', 'notify'],
  ['inventory-orders', 'inventory', 'orders']
]

test('hero disclosure exposes all canonical services and connection endpoints', async ({
  page
}) => {
  await page.goto('/gallery/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  const summary = page.getByText(disclosure, { exact: true })
  const items = page.getByRole('region', {
    name: 'Commerce sample graph items'
  })
  await expect(items).toBeHidden()
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(items).toBeVisible()
  await expect(
    items.getByRole('list', { name: 'Nodes', exact: true }).locator('li')
  ).toHaveCount(7)
  await expect(
    items.getByRole('list', { name: 'Edges', exact: true }).locator('li')
  ).toHaveCount(7)
  for (const label of [
    'Storefront',
    'API',
    'Checkout',
    'Orders',
    'Inventory',
    'Payments',
    'Notify'
  ]) {
    await expect(
      items.getByRole('button', { name: `Focus node ${label}`, exact: true })
    ).toBeVisible()
  }
  for (const [id, source, target] of connections) {
    await expect(
      items.getByRole('button', {
        name: `Focus edge ${source} → ${target} (${id})`,
        exact: true
      })
    ).toBeAttached()
  }
  await expect(items.getByText('Analysis results only')).toHaveCount(0)
})

test('service picker and text companion share the map inspection state', async ({
  page
}) => {
  await page.goto('/gallery/')
  const picker = page.getByLabel('Inspect a service')
  const details = page.getByRole('region', { name: 'Service details' })
  await picker.selectOption('checkout')
  await expect(details.getByRole('heading')).toHaveText('Checkout')
  await expect(details).toContainText('Orders · Inventory · Payments')
  await page.getByText(disclosure, { exact: true }).click()
  await expect(
    page.getByRole('checkbox', { name: 'Select node Checkout', exact: true })
  ).toBeChecked()
  await picker.selectOption('')
  await expect(details.getByRole('heading')).toHaveText('Commerce network')
  await page
    .getByRole('checkbox', { name: /Select edge checkout → payments/ })
    .check()
  await expect(details.getByRole('heading')).toHaveText('Checkout → Payments')
  await expect(picker).toHaveValue('connection')
  await picker.selectOption('orders')
  await expect(details.getByRole('heading')).toHaveText('Orders')
  await expect(details).toContainText('Notify')
})

test('hero keyboard search, focus and selection retain context through appearance and cached-page events', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/gallery/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  const summary = page.getByText(disclosure, { exact: true })
  await summary.focus()
  await page.keyboard.press('Enter')
  const items = page.getByRole('region', {
    name: 'Commerce sample graph items'
  })
  const search = items.getByRole('searchbox', { name: searchLabel })
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  await search.fill('checkout payments')
  await expect(items.locator('li')).toHaveCount(1)
  const focus = items.getByRole('button', {
    name: 'Focus edge checkout → payments (checkout-payments)',
    exact: true
  })
  await page.keyboard.press('Shift+Tab')
  await expect(summary).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(focus).toBeFocused()
  await expect(focus.locator('..')).toHaveAttribute('data-focused', 'true')
  await page.keyboard.press('Tab')
  const selection = items.getByRole('checkbox', {
    name: 'Select edge checkout → payments (checkout-payments)',
    exact: true
  })
  await expect(selection).toBeFocused()
  await page.keyboard.press('Space')
  await expect(selection).toBeChecked()
  await page.keyboard.press('Tab')
  expect(
    await items.evaluate(
      (root) =>
        document.activeElement !== document.body &&
        !root.contains(document.activeElement)
    )
  ).toBe(true)
  await page.keyboard.press('Shift+Tab')
  await expect(selection).toBeFocused()
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expect(selection).toBeChecked()
  await expect(focus.locator('..')).toHaveAttribute('data-focused', 'true')
  await page.evaluate(() => {
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true })
    )
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true })
    )
  })
  await expect(search).toHaveValue('checkout payments')
  await expect(selection).toBeChecked()
  await search.fill('')
  await expect(items.locator('li')).toHaveCount(14)
  await expect(selection).toBeChecked()
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: false })
    )
  )
  await expect(page.locator('#hero-graph canvas')).toHaveCount(0)
  await expect(page.locator('.graphora-companion')).toHaveCount(0)
  await expect(page.locator('#hero-items-status')).toContainText(
    'sample has been released'
  )
  expect(errors).toEqual([])
})

test('expanded hero text stays locally scrollable in both appearances at narrow widths', async ({
  page
}) => {
  await page.goto('/gallery/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  await page.getByText(disclosure, { exact: true }).click()
  for (const appearance of ['light', 'dark']) {
    await page
      .getByLabel('Appearance', { exact: true })
      .selectOption(appearance)
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 844 })
      const search = page.getByRole('searchbox', { name: searchLabel })
      await search.focus()
      await expect(search).toBeFocused()
      expect(
        await search.evaluate((input) => getComputedStyle(input).outlineStyle)
      ).toBe('solid')
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      const bounds = await page.locator('.graphora-companion').boundingBox()
      expect(bounds!.height).toBeLessThanOrEqual(360)
      expect(bounds!.x).toBeGreaterThanOrEqual(0)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
      const finalConnection = page.getByRole('button', {
        name: 'Focus edge inventory → orders (inventory-orders)',
        exact: true
      })
      await finalConnection.focus()
      await expect(finalConnection).toBeFocused()
      const scroll = await finalConnection.evaluate((button) => {
        const companion = button.closest<HTMLElement>('.graphora-companion')!
        const viewport = companion.getBoundingClientRect()
        const item = button.getBoundingClientRect()
        return {
          top: companion.scrollTop,
          itemTop: item.top,
          itemBottom: item.bottom,
          viewportTop: viewport.top,
          viewportBottom: viewport.bottom
        }
      })
      expect(scroll.top).toBeGreaterThan(0)
      expect(scroll.itemTop).toBeGreaterThanOrEqual(scroll.viewportTop)
      expect(scroll.itemBottom).toBeLessThanOrEqual(scroll.viewportBottom)
    }
  }
})

test('Tab scrolls the entire focus outline into view inside the hero companion', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/gallery/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  await page.getByText(disclosure, { exact: true }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('searchbox', { name: searchLabel })).toBeFocused()

  const items = page.getByRole('region', {
    name: 'Commerce sample graph items'
  })
  const controls = items.locator('li :is(button, input)')
  await expect(controls).toHaveCount(28)
  for (const control of await controls.all()) {
    await page.keyboard.press('Tab')
    await expect(control).toBeFocused()
    const { clearance, outline } = await control.evaluate((element) => {
      const viewport = element
        .closest('.graphora-companion')!
        .getBoundingClientRect()
      const bounds = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return {
        clearance: Math.min(
          bounds.top - viewport.top,
          viewport.bottom - bounds.bottom
        ),
        outline:
          parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
      }
    })
    expect(outline).toBeGreaterThan(0)
    // Allow for subpixel layout and integer scroll rounding.
    expect(clearance).toBeGreaterThanOrEqual(outline - 1)
  }
  expect(await items.evaluate((element) => element.scrollTop)).toBeGreaterThan(
    0
  )
})
