import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { bundle } from './bundle'
import type {} from './keyboard-page'

// Everything here happens with key presses. A test never clicks or sets the
// focus itself, so a control that keys cannot reach makes it fail.
test.use({ viewport: { width: 1000, height: 700 } })

let script: string
test.beforeAll(async () => {
  script = await bundle('keyboard-page.tsx')
})

async function open(page: Page) {
  // A real address, because the accessibility check needs one.
  await page.route('http://graph.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html lang="en"><title>Services</title><main id="root"></main>'
    })
  )
  await page.goto('http://graph.test/')
  await page.addScriptTag({ content: script })
  const list = page.getByRole('listbox', { name: 'Nodes and edges' })
  await expect(list.getByRole('option')).toHaveCount(9)
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key)
  }
  return {
    list,
    press,
    selected: page.getByLabel('Selected', { exact: true }),
    note: page.getByLabel('Note', { exact: true }),
    /** The item that a screen reader reads now. */
    current: () =>
      list.evaluate(
        (element) =>
          element.ownerDocument.getElementById(
            element.getAttribute('aria-activedescendant') ?? ''
          )?.textContent
      ),
    state: () =>
      page.evaluate(() => ({
        zoom: window.keyboardGraph.zoom,
        positions: window.keyboardGraph.positions
      })),
    /** Presses Tab until the control has the focus. */
    tabTo: async (name: string) => {
      for (let step = 0; step < 15; step++) {
        await press('Tab')
        const focused = await page.evaluate(() => {
          const element = document.activeElement
          return element?.getAttribute('aria-label') || element?.textContent
        })
        if (focused === name) return
      }
      throw new Error(`Tab does not reach "${name}".`)
    }
  }
}

test('finds nodes and follows connections', async ({ page }) => {
  const { list, press, current, selected, tabTo } = await open(page)
  await tabTo('Nodes and edges')
  await expect(list).toBeFocused()
  await press('o')
  await expect.poll(current).toBe('Orders')

  // Against the arrows to the web shop, and with them to the search.
  await press('Alt+ArrowLeft')
  await expect.poll(current).toBe('Web shop → Orders')
  await expect(
    list.getByRole('option', { name: 'Web shop → Orders' })
  ).toHaveAttribute('aria-description', 'Connection 1 of 3 of Orders')
  await press('Alt+ArrowLeft')
  await expect.poll(current).toBe('Web shop')
  await press('Alt+ArrowDown')
  await expect.poll(current).toBe('Web shop → Orders')
  await press('Alt+ArrowDown')
  await expect.poll(current).toBe('Web shop → Search')
  await press('Alt+ArrowRight')
  await expect.poll(current).toBe('Search')
  await press('Enter')
  await expect(selected).toHaveText('search')

  // The page did not go back or forward.
  expect(page.url()).toBe('http://graph.test/')
})

test('selects several nodes and moves one', async ({ page }) => {
  const { press, selected, state, tabTo } = await open(page)
  await tabTo('Nodes and edges')
  await press('Space', 'ArrowDown', 'ArrowDown', 'Shift+Space')
  await expect(selected).toHaveText('web, orders, search')
  await press('Escape')
  await expect(selected).toHaveText('')

  const before = await state()
  await press('Shift+ArrowRight', 'Shift+ArrowDown')
  await expect
    .poll(async () => (await state()).positions.search.x)
    .toBeGreaterThan(before.positions.search.x)
  const after = await state()
  expect(after.positions.search.y).toBeGreaterThan(before.positions.search.y)
  expect(after.positions.orders).toEqual(before.positions.orders)
})

test('moves several nodes together', async ({ page }) => {
  const { press, state, tabTo } = await open(page)
  await tabTo('Nodes and edges')
  await press('Space', 'ArrowDown', 'Space')
  const before = await state()
  await tabTo('Move selection')
  // The button learns about the selection with the next frame.
  await expect(
    page.getByRole('button', { name: 'Move selection' })
  ).toBeEnabled()
  await press('Enter', 'ArrowRight', 'ArrowRight', 'Escape')
  await expect
    .poll(async () => (await state()).positions.web.x)
    .toBeGreaterThan(before.positions.web.x)
  const { positions } = await state()
  expect(positions.orders.x - positions.web.x).toBeCloseTo(
    before.positions.orders.x - before.positions.web.x
  )
  expect(positions.search).toEqual(before.positions.search)
})

test('zooms and shows the whole graph', async ({ page }) => {
  const { press, state, tabTo } = await open(page)
  const before = await state()
  await tabTo('Zoom in')
  await press('Enter', 'Space')
  await expect
    .poll(async () => (await state()).zoom)
    .toBeGreaterThan(before.zoom * 1.5)
  await tabTo('Zoom out')
  const near = (await state()).zoom
  await press('Enter')
  await expect.poll(async () => (await state()).zoom).toBeLessThan(near)
  await tabTo('Show whole graph')
  await press('Enter')
  await expect.poll(async () => (await state()).zoom).toBeLessThanOrEqual(1.25)
})

test('closes and opens a group', async ({ page }) => {
  const { list, press, tabTo } = await open(page)
  await tabTo('Finance')
  const button = page.getByRole('button', { name: 'Finance' })
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await press('Enter')
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await expect(list.getByRole('option', { name: 'Ledger' })).toHaveCount(0)
  await expect(button).toBeFocused()
  await press('Space')
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect(
    list.getByRole('option', { name: 'Ledger', exact: true })
  ).toHaveCount(1)
})

test('searches and filters', async ({ page }) => {
  const { list, press, selected, tabTo } = await open(page)
  await tabTo('Search')
  await page.keyboard.type('pay')
  await expect(
    page.getByRole('option', { name: 'Payments', exact: true }).last()
  ).toBeVisible()
  await press('ArrowDown', 'Enter')
  await expect(selected).toHaveText('payments')

  await tabTo('Filter')
  await press('Enter')
  const shop = page.getByRole('checkbox', { name: /Shop/ })
  for (let step = 0; step < 6; step++) {
    if (await shop.evaluate((element) => element === document.activeElement))
      break
    await press('Tab')
  }
  await expect(shop).toBeFocused()
  await press('Space')
  await expect
    .poll(() => list.getByRole('option').allTextContents())
    .not.toContain('Orders')
})

test('opens the menu of a node, exports and leaves', async ({ page }) => {
  const { list, press, note, tabTo } = await open(page)
  await tabTo('Nodes and edges')
  await press('l')
  await press('Shift+F10')
  await expect(page.getByRole('menuitem', { name: 'Copy name' })).toBeFocused()
  await press('Enter')
  await expect(note).toHaveText('Copied Ledger')
  await expect(list).toBeFocused()
  await press('Shift+F10', 'ArrowDown', 'Enter')
  await expect(note).toHaveText('Exported the graph')

  await tabTo('After')
  await press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'After' })).not.toBeFocused()
})

test('has no violations of WCAG 2.2 AA that axe can find', async ({ page }) => {
  const { press, tabTo } = await open(page)
  const check = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations).toEqual([])
  }
  await tabTo('Nodes and edges')
  await press('Enter')
  await check()
  await press('Shift+F10')
  await expect(page.getByRole('menu')).toBeVisible()
  await check()
  await press('Escape')
  await tabTo('Filter')
  await press('Enter')
  await check()
})
