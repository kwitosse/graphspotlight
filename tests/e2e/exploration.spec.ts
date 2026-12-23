import { expect, test } from '@playwright/test'

test('semantic companion synchronizes Canvas, independent focus/selection, search and hidden matches', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/exploration/')
  const companion = page.getByRole('region', {
    name: 'Graph items',
    exact: true
  })
  const search = page.getByRole('searchbox', { name: 'Search graph items' })
  const web = page.getByRole('button', { name: 'Focus node Web', exact: true })
  const api = page.getByRole('button', { name: 'Focus node API', exact: true })
  const selectedWeb = page.getByRole('checkbox', {
    name: 'Select node Web',
    exact: true
  })
  await expect(companion.getByRole('list')).toHaveCount(2)
  await expect(companion.getByRole('status')).toContainText(
    '5 matches: 5 visible, 0 hidden'
  )
  await web.focus()
  await expect(
    companion.locator('[data-graphora-item="node:web"]')
  ).toHaveAttribute('data-focused', 'true')
  await expect(selectedWeb).not.toBeChecked()
  await selectedWeb.check()
  await api.focus()
  await expect(selectedWeb).toBeChecked()
  await expect(companion.getByRole('status')).toContainText(
    '1 selected. Focused API.'
  )
  // API is fixed at x=100, y=0; camera center is (0,50), zoom 1.
  const box = (await page.locator('#graph').boundingBox())!
  await page.mouse.click(
    box.x + box.width / 2 + 100,
    box.y + box.height / 2 - 50
  )
  await expect(
    page.getByRole('checkbox', { name: 'Select node API', exact: true })
  ).toBeChecked()
  await expect(selectedWeb).not.toBeChecked()
  await search.fill('backend')
  await expect(search).toBeFocused()
  await expect(companion.getByRole('status')).toContainText(
    '1 matches: 1 visible, 0 hidden'
  )
  await page.getByRole('button', { name: 'Hide backend' }).click()
  await expect(api).toBeDisabled()
  await expect(companion.getByRole('status')).toContainText(
    '0 visible, 1 hidden'
  )
  await expect(companion).toContainText(
    'Hidden by the current view filters or grouping.'
  )
  await page.getByRole('button', { name: 'Hide backend' }).click()
  await expect(api).toBeEnabled()
  await search.fill('')
  const edge = page.getByRole('button', {
    name: 'Focus edge Calls API',
    exact: true
  })
  await edge.focus()
  await edge.press('Enter')
  await expect(
    companion.locator('[data-graphora-item="edge:calls"]')
  ).toHaveAttribute('data-focused', 'true')
  await expect(
    page.getByRole('checkbox', { name: 'Select edge Calls API', exact: true })
  ).not.toBeChecked()
  await page.getByRole('button', { name: 'Remove API' }).click()
  await expect(api).toHaveCount(0)
  await expect(edge).toHaveCount(0)
  await expect(companion.getByRole('status')).toContainText('0 selected.')
  expect(errors).toEqual([])
})

test('retains DOM input/row focus, restores focus after search removal and remounts cleanly on mobile', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/vanilla/exploration/')
  const search = page.getByRole('searchbox', { name: 'Search graph items' })
  const api = page.getByRole('button', { name: 'Focus node API', exact: true })
  await api.focus()
  await expect(api).toBeFocused()
  await page
    .getByRole('button', { name: 'Reverse item order' })
    .evaluate((button: HTMLButtonElement) => button.click())
  await expect(api).toBeFocused()
  await expect(
    page.getByRole('list', { name: 'Nodes', exact: true }).locator('li').first()
  ).toHaveAttribute('data-graphora-item', 'node:docs')
  // Apply a source query without moving DOM focus to the input first.
  await search.evaluate((input: HTMLInputElement) => {
    input.value = 'web'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(search).toBeFocused()
  await search.fill('frontend')
  await search.press('ArrowLeft')
  await expect(search).toBeFocused()
  await expect(search).toHaveValue('frontend')
  for (let index = 0; index < 3; index++) {
    await page.getByRole('button', { name: 'Recreate the list' }).click()
    await expect(search).toHaveCount(1)
    await expect(
      page.getByRole('region', { name: 'Graph items', exact: true })
    ).toHaveCount(1)
  }
  await search.fill('')
  const check = page.getByRole('checkbox', {
    name: 'Select node Web',
    exact: true
  })
  await check.focus()
  await check.press('Space')
  await expect(check).toBeChecked()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})
