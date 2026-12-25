import { expect, test, type Page } from '@playwright/test'

const watchErrors = (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return errors
}

for (const kind of ['vanilla', 'react'] as const) {
  test(`${kind} group scope: enter, breadcrumb and Back without the Canvas`, async ({
    page
  }) => {
    const errors = watchErrors(page)
    await page.goto(`/${kind}/group-scope/`)
    const graph = page.locator('.scope-graph')
    const path = page.getByRole('navigation', { name: 'Group path' })
    await expect(graph.locator('canvas').first()).toBeVisible()
    await expect(graph).toHaveAttribute('data-scope-status', 'overview')

    await page.getByRole('button', { name: /^Open Company/ }).click()
    await page.getByRole('button', { name: /^Open Platform/ }).click()
    await page.getByRole('button', { name: /^Open Payments/ }).click()
    await expect(graph).toHaveAttribute('data-scope', 'payments')
    await expect(path.locator('[aria-current="location"]')).toHaveText(
      'Payments'
    )
    await expect(page.getByText(/Checkout → Payments API/)).toBeVisible()

    await path.getByRole('button', { name: 'Platform' }).click()
    await expect(graph).toHaveAttribute('data-scope', 'platform')
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(graph).toHaveAttribute('data-scope', 'company')
    await path.getByRole('button', { name: 'Overview' }).click()
    await expect(graph).toHaveAttribute('data-scope-status', 'overview')

    await page.getByRole('button', { name: /^Open Company/ }).click()
    await page.getByRole('button', { name: /^Open Labs/ }).click()
    await expect(graph).toHaveAttribute('data-scope-status', 'empty-group')
    expect(errors).toEqual([])
  })

  test(`${kind} group scope: keyboard entry and Escape`, async ({ page }) => {
    await page.goto(`/${kind}/group-scope/`)
    const graph = page.locator('.scope-graph')
    await expect(graph.locator('canvas').first()).toBeVisible()
    // The page makes the graph focusable when it starts to listen for keys. In
    // a slow browser that is later than the first look of the Canvas.
    await expect(graph).toHaveAttribute('tabindex', '0')
    await graph.focus()
    const status = page.getByRole('status')
    for (let step = 0; step < 8; step++) {
      const previous = await status.innerText()
      await page.keyboard.press('ArrowRight')
      // The status follows the focus a moment later. Reading it too early
      // walks past the group and presses Enter on another node.
      await expect(status).not.toHaveText(previous)
      if ((await status.innerText()).includes('Enter opens')) break
    }
    await page.keyboard.press('Enter')
    await expect(graph).not.toHaveAttribute('data-scope', '')
    await page.keyboard.press('Escape')
    await expect(graph).toHaveAttribute('data-scope-status', 'overview')
  })
}
