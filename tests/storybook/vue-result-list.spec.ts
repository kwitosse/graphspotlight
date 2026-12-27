import { expect, test } from '@playwright/test'

test('finds a service, selects it and explains a hidden one', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=vue-result-list--find-services&viewMode=story'
  )
  const list = page.getByRole('region', { name: 'Services' })
  await expect(list.getByRole('status')).toHaveText('Type a service name.')
  await page.getByLabel('Find a service').fill('a')
  await expect(list.getByRole('button')).toHaveText([
    'Cart',
    'Catalog',
    'Warehouse'
  ])
  await list.getByRole('button', { name: 'Warehouse' }).focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('option', { name: /Warehouse/, selected: true })
  ).toBeAttached()

  await page.getByLabel('Only team Shop').check()
  await expect(list.getByRole('button', { name: 'Warehouse' })).toBeDisabled()
  await expect(list).toContainText('Hidden by the filter')
  await page.getByLabel('Find a service').fill('xyz')
  await expect(list.getByRole('status')).toHaveText('Found: 0')
  await expect(list.getByRole('button')).toHaveCount(0)
})
