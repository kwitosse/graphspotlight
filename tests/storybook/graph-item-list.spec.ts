import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const open = (page: Page, story: string) =>
  page.goto(
    `/storybook/iframe.html?id=graph-item-list--${story}&viewMode=story`
  )

test('reaches, selects and moves graph items with the keyboard', async ({
  page
}) => {
  await open(page, 'use-the-keyboard')
  const graph = page.getByRole('group', { name: 'Service map' })
  const list = graph.getByRole('listbox', { name: 'Nodes and edges' })
  await expect(list.getByRole('option')).toHaveText([
    'Gateway',
    'Orders',
    'Payments',
    'Gateway → Orders',
    'Orders → Payments'
  ])
  await page.getByLabel('Keyboard access').focus()
  await page.keyboard.press('Tab')
  await expect(list).toBeFocused()
  const before = await graph.locator('canvas').first().screenshot()
  await page.keyboard.press('ArrowDown')
  await expect
    .poll(async () =>
      before.equals(await graph.locator('canvas').first().screenshot())
    )
    .toBe(false)
  await page.keyboard.press('Space')
  await page.keyboard.press('End')
  await page.keyboard.press('Space')
  const selected = page.getByLabel('Selected items')
  await expect(selected).toHaveText('orders, orders-payments')
  await expect(list.getByRole('option', { selected: true })).toHaveText([
    'Orders',
    'Orders → Payments'
  ])
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect(selected).toHaveText('gateway')
  await page.keyboard.press('Shift+ArrowRight')
  await expect(graph.locator('[aria-live]')).toHaveText(
    /^Gateway moved \d+ right$/
  )
  await page.keyboard.press('Escape')
  await expect(selected).toHaveText('None')
  await page.keyboard.press('Tab')
  await expect(list).not.toBeFocused()
})

test('follows connections and jumps to a name with the keyboard', async ({
  page
}) => {
  await open(page, 'use-the-keyboard')
  const graph = page.getByRole('group', { name: 'Service map' })
  const list = graph.getByRole('listbox')
  await page.getByLabel('Keyboard access').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('p')
  const payments = list.getByRole('option', { name: 'Payments', exact: true })
  await expect(payments).toHaveAttribute('aria-description', '1 connection')
  await page.keyboard.press('Alt+ArrowRight')
  await expect(graph.locator('[aria-live]')).toHaveText(
    'Payments has no outgoing connections'
  )
  await page.keyboard.press('Alt+ArrowLeft')
  await page.keyboard.press('Alt+ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Selected items')).toHaveText('orders')

  await page.getByLabel('Keyboard access').selectOption('german')
  await list.focus()
  await page.keyboard.press('Alt+ArrowUp')
  await expect(list.locator('[aria-description]')).toHaveAttribute(
    'aria-description',
    /^Verbindung \d von \d von /
  )
})

test('keeps the layout, passes axe and translates or removes the list', async ({
  page
}) => {
  await open(page, 'use-the-keyboard')
  const access = page.getByLabel('Keyboard access')
  const graph = page.getByRole('group', { name: 'Service map' })
  await expect(graph.getByRole('listbox')).toHaveCount(1)
  const results = await new AxeBuilder({ page })
    .include('[aria-label="Service map"]')
    .analyze()
  expect(results.violations).toEqual([])
  const size = () =>
    page.evaluate(() => {
      const { scrollWidth, scrollHeight } = document.documentElement
      const canvas = document.querySelector(
        '[aria-label="Service map"] canvas'
      )!
      const { x, y, width, height } = canvas.getBoundingClientRect()
      return [scrollWidth, scrollHeight, x, y, width, height]
    })
  const withList = await size()

  await access.selectOption('german')
  await expect(
    graph.getByRole('listbox', { name: 'Dienste und Verbindungen' })
  ).toBeVisible()
  await expect(
    graph.getByRole('option', { name: 'Gateway nutzt Orders' })
  ).toHaveCount(1)

  await access.selectOption('off')
  const image = page.getByRole('img', { name: 'Service map' })
  await expect(image).toHaveAttribute('tabindex', '0')
  await expect(image.locator('[role="listbox"]')).toHaveCount(0)
  expect(await size()).toEqual(withList)
})

test('attaches the list in plain TypeScript', async ({ page }) => {
  await open(page, 'attach-in-type-script')
  const list = page.getByRole('listbox', { name: 'Services and calls' })
  await expect(list.getByRole('option').last()).toHaveText(
    'Orders charges Payments'
  )
  await expect(
    list.getByRole('option', { name: 'Orders', exact: true })
  ).toHaveAttribute('aria-description', 'Part of Sales')
  await list.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Selected items')).toHaveText('Orders')
  await page.keyboard.press('+')
  await expect(page.getByLabel('Zoom', { exact: true })).toHaveText('125%')
  await expect(list).toBeFocused()
})

test('reads the picture instead of the data', async ({ page }) => {
  await open(page, 'read-in-picture-order')
  const graph = page.getByRole('group', { name: 'Release steps' })
  const options = graph.getByRole('option')
  await expect(options.first()).toHaveText('Commit')
  await expect(options.nth(3)).toHaveText('Release')
  await page.getByLabel('Screen readers hear').selectOption('data')
  await expect(options.first()).toHaveText('Run tests')
})
