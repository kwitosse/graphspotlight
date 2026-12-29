import { expect, test } from '@playwright/test'

test('turns shared values into nodes, hides them and merges them', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--shared-values&viewMode=story'
  )
  const itemsOf = (name: string) =>
    page.getByRole('group', { name, exact: true }).getByRole('option')
  const items = itemsOf('Club members')
  const streets = page.getByLabel('Shared streets')
  const phones = page.getByLabel('Shared phone numbers')
  const direct = page.getByLabel('Connect members directly')

  // Ten members and two edges, then three streets with 3, 2 and 2 members, but
  // not the streets used once.
  await expect(items).toHaveCount(12 + 3 + 7)
  await expect(items.filter({ hasText: 'Lake View 3' })).toHaveCount(0)
  await phones.check()
  await expect(items).toHaveCount(12 + 3 + 7 + 4 + 8)

  // The values are hidden, and an edge connects the members of each.
  await direct.check()
  await expect(items.filter({ hasText: 'Mill Lane 4' })).toHaveCount(0)
  await expect.poll(() => items.count()).toBeGreaterThan(12)
  await direct.uncheck()
  await expect(items).toHaveCount(12 + 3 + 7 + 4 + 8)
  await streets.uncheck()
  await phones.uncheck()
  await expect(items).toHaveCount(12)

  const register = itemsOf('Club register')
  await expect(register).toHaveCount(5 + 2)
  await page.getByLabel('Streets inside the members').uncheck()
  await expect(register).toHaveCount(5 + 2 + 7)
  expect(errors).toEqual([])
})

test('works without a framework', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--shared-values-without-react&viewMode=story'
  )
  const shown = page.getByRole('status')
  await expect(shown).toContainText('Tomato (2)')
  await expect(shown).not.toContainText('Salt')
  await expect(shown).toContainText('Connections: 10')
  await page.getByRole('button', { name: 'Connect dishes directly' }).click()
  await expect(shown).toHaveText(
    'Tomato soup, Pasta bake, Onion tart, Focaccia, Green salad. Connections: 5'
  )
  await page.getByRole('button', { name: 'Merge ingredients' }).click()
  await expect(shown).toContainText('Tomato soup: Tomato, Onion, Basil')
  await expect(shown).toContainText('Connections: 0')
  await page.getByRole('button', { name: 'Only dishes' }).click()
  await expect(shown).not.toContainText('soup: Tomato')
  await page.getByRole('button', { name: 'Show ingredients' }).click()
  await expect(shown).toContainText('Connections: 10')
})
