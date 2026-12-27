import { expect, test, type Page } from '@playwright/test'

/** Where the lines on the Canvas meet the right side of a card. */
const lineAt = (page: Page, table: string, y: number) =>
  page.evaluate(
    ([table, y]) => {
      const card = [
        ...document.querySelectorAll('[data-graphspotlight-card]')
      ].find((element) =>
        element.querySelector('header')?.textContent?.startsWith(table)
      )!
      const { right } = card.getBoundingClientRect()
      const canvas = document.querySelector('canvas')!
      const box = canvas.getBoundingClientRect()
      const scale = canvas.width / box.width
      const { data } = canvas
        .getContext('2d')!
        .getImageData(
          Math.round((right + 5 - box.left) * scale),
          Math.round((y - box.top - 2) * scale),
          1,
          Math.round(4 * scale)
        )
      const background = canvas.getContext('2d')!.getImageData(2, 2, 1, 1).data
      let difference = 0
      for (let i = 0; i < data.length; i += 1)
        difference = Math.max(difference, Math.abs(data[i] - background[i % 4]))
      return difference > 40
    },
    [table, y] as const
  )

test('lines lead from row to row and follow the cards', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=card-rows--columns-of-tables&viewMode=story'
  )
  const card = (table: string) =>
    page.locator('[data-graphspotlight-card]', {
      has: page.getByRole('button', { name: `Columns of ${table}` })
    })
  const row = (table: string, name: string) =>
    card(table).getByRole('button', { name, exact: true })
  const middle = async (table: string, name: string) => {
    const box = (await card(table)
      .getByText(name, { exact: true })
      .boundingBox())!
    return box.y + box.height / 2
  }
  await expect(row('raw_orders', 'tax')).toBeVisible()
  await expect
    .poll(async () =>
      lineAt(page, 'raw_orders', await middle('raw_orders', 'tax'))
    )
    .toBe(true)
  // No edge names this row.
  expect(
    await lineAt(page, 'raw_orders', await middle('raw_orders', 'note'))
  ).toBe(false)

  await row('orders', 'total').click()
  await expect(page.getByRole('status')).toHaveText(
    'orders.total, revenue.total, raw_orders.net, raw_orders.tax. Tables: 3. Lines: 3.'
  )
  await expect(row('orders', 'total')).toHaveAttribute('aria-pressed', 'true')
  await expect(row('raw_orders', 'net')).toHaveAttribute('data-on-path', 'true')
  await expect(row('raw_orders', 'id')).not.toHaveAttribute('data-on-path')

  // The Tab key reaches the rows of the selected card.
  await row('orders', 'total').focus()
  await page.keyboard.press('Shift+Tab')
  await expect(row('orders', 'customer_id')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText(
    'orders.customer_id, raw_orders.customer. Tables: 2. Lines: 1.'
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('status')).toHaveText('Click a column.')

  // Without its rows, the lines of a card end at its middle.
  const before = await middle('raw_orders', 'tax')
  await page.getByRole('button', { name: 'Columns of raw_orders' }).click()
  await expect(row('raw_orders', 'tax')).toHaveCount(0)
  await expect.poll(() => lineAt(page, 'raw_orders', before)).toBe(false)
  await page.getByRole('button', { name: 'Columns of raw_orders' }).click()
  await expect
    .poll(async () =>
      lineAt(page, 'raw_orders', await middle('raw_orders', 'tax'))
    )
    .toBe(true)
  expect(errors).toEqual([])
})
