import { expect, test, type Page } from '@playwright/test'

/** Whether a line on the Canvas ends right beside a card, at this height. */
const lineAt = (page: Page, table: string, side: 'left' | 'right', y: number) =>
  page.evaluate(
    ([table, side, y]) => {
      const card = [
        ...document.querySelectorAll('[data-graphspotlight-card]')
      ].find(
        (element) =>
          element.querySelector('button')?.ariaLabel === `Columns of ${table}`
      )!
      const box = card.getBoundingClientRect()
      const canvas = document.querySelector('canvas')!
      const area = canvas.getBoundingClientRect()
      const scale = canvas.width / area.width
      const context = canvas.getContext('2d')!
      const x = side === 'left' ? box.left - 5 : box.right + 5
      const { data } = context.getImageData(
        Math.round((x - area.left) * scale),
        Math.round((y - area.top - 2) * scale),
        1,
        Math.round(4 * scale)
      )
      const background = context.getImageData(2, 2, 1, 1).data
      return data.some((value, i) => Math.abs(value - background[i % 4]) > 40)
    },
    [table, side, y] as const
  )

for (const framework of ['vue', 'svelte', 'angular'])
  test(`${framework} draws nodes as own components`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/node-cards/`)

    const cards = page.locator('[data-graphspotlight-card]')
    const toggle = (table: string) =>
      page.getByRole('button', { name: `Columns of ${table}`, exact: true })
    const card = (table: string) => cards.filter({ has: toggle(table) })
    const column = (table: string, name: string) =>
      card(table).getByText(name, { exact: true })
    const box = async (table: string) => (await card(table).boundingBox())!
    const middle = async (table: string, name: string) => {
      const { y, height } = (await column(table, name).boundingBox())!
      return y + height / 2
    }
    const path = page.getByLabel('Column path')

    await expect(cards).toHaveCount(5)
    await expect(toggle('raw_orders')).toBeVisible()
    // The lines lead from column to column.
    await expect
      .poll(async () =>
        lineAt(
          page,
          'raw_orders',
          'right',
          await middle('raw_orders', 'customer')
        )
      )
      .toBe(true)
    expect(
      await lineAt(
        page,
        'orders',
        'left',
        await middle('orders', 'customer_id')
      )
    ).toBe(true)
    // No line names this column.
    expect(
      await lineAt(
        page,
        'raw_orders',
        'right',
        await middle('raw_orders', 'id')
      )
    ).toBe(false)

    // The layout knows the size of the cards, and the camera shows all of them.
    const area = (await page.locator('canvas').first().boundingBox())!
    const boxes = await Promise.all(
      (await cards.all()).map(async (item) => (await item.boundingBox())!)
    )
    for (const [i, a] of boxes.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(area.x)
      expect(a.y).toBeGreaterThanOrEqual(area.y)
      expect(a.x + a.width).toBeLessThanOrEqual(area.x + area.width)
      expect(a.y + a.height).toBeLessThanOrEqual(area.y + area.height)
      for (const b of boxes.slice(i + 1))
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y
        ).toBe(true)
    }

    // A button inside a card works. It neither selects nor drags the card.
    const selected = page.locator('.table.selected')
    const open = await box('raw_orders')
    await toggle('raw_orders').click()
    await expect(toggle('raw_orders')).toHaveAttribute('aria-expanded', 'false')
    await expect(column('raw_orders', 'net')).toHaveCount(0)
    await expect(selected).toHaveCount(0)
    await expect
      .poll(async () => (await box('raw_orders')).height)
      .toBeLessThan(open.height / 2)
    await toggle('raw_orders').click()
    await expect(column('raw_orders', 'net')).toBeVisible()

    // A column shows its whole path.
    await column('orders', 'total').click()
    await expect(path).toHaveText(
      /^(?=.*raw_orders\.net)(?=.*raw_orders\.tax)(?=.*orders\.total)(?=.*revenue\.total)/
    )
    await expect(page.locator('.column[data-selected]')).toHaveText('total')
    await expect(page.locator('[data-on-path]')).toHaveCount(4)
    // The keyboard reaches the columns of the selected card.
    await column('orders', 'total').press('Escape')
    await expect(path).toHaveText('None')
    await column('orders', 'customer_id').press('Enter')
    await expect(path).toContainText('raw_orders.customer')
    await column('orders', 'customer_id').click()
    await expect(path).toHaveText('None')

    // Drag a card at its header. The line follows, and the rest stays.
    const before = await box('raw_customers')
    const other = await box('orders')
    await page.mouse.move(before.x + 40, before.y + 10)
    await page.mouse.down()
    await page.mouse.move(before.x + 45, before.y - 5, { steps: 3 })
    await page.mouse.move(before.x + 55, before.y - 20, { steps: 5 })
    await page.mouse.up()
    await expect
      .poll(async () => Math.round((await box('raw_customers')).y))
      .toBeLessThan(before.y - 20)
    expect((await box('orders')).y).toBeCloseTo(other.y, 0)
    await expect
      .poll(async () =>
        lineAt(
          page,
          'raw_customers',
          'right',
          await middle('raw_customers', 'country')
        )
      )
      .toBe(true)

    // A click beside the button selects the card.
    const { x, y } = await box('revenue')
    await page.mouse.click(x + 30, y + 14)
    await expect(selected).toHaveCount(1)
    await expect(selected).toContainText('revenue')
    expect(errors).toEqual([])
  })
