import { expect, test } from '@playwright/test'

test('runs the hop rings example in the Storybook catalog', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=explore-demos--vanilla-hop-rings&viewMode=story'
  )
  const example = page.frameLocator('iframe.catalog-frame')
  await expect(example.locator('#graph canvas')).toBeVisible()
  await example.getByLabel('Destination service').selectOption('ledger')
  await expect(example.locator('#route-status')).toHaveText(
    '2 hops · Gateway → Payments → Ledger'
  )
  await expect(page.getByRole('link', { name: 'Read source' })).toHaveAttribute(
    'href',
    '../source/examples/vanilla/hop-rings/src/recipe.ts.html'
  )
})
