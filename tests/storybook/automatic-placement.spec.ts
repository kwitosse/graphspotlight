import { expect, test } from '@playwright/test'

test('arranges nodes without positions unless placement is off', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=automatic-placement--nodes-without-positions&viewMode=story'
  )
  const status = page.getByRole('status')
  await expect(status).toHaveText('5 services at 5 different places.')
  await page.getByLabel('Placement').selectOption('none')
  await expect(status).toHaveText('5 services at 1 different places.')
  await page.getByLabel('Placement').selectOption('layout')
  await expect(status).toHaveText('5 services at 5 different places.')
})

test('arranges nodes once in plain TypeScript', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=automatic-placement--start-initial-layout&viewMode=story'
  )
  await page.getByRole('button', { name: 'Arrange services' }).click()
  await expect(page.getByRole('status')).toHaveText(
    '2 services at 2 different places.'
  )
  await page.getByLabel('Show Payments').check()
  await expect(page.getByRole('status')).toHaveText(
    '3 services at 3 different places.'
  )
})

test('shares one selection between the React list and the graph', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=graph-companion--add-list-in-react&viewMode=story'
  )
  const list = page.getByRole('region', { name: 'Services and connections' })
  const orders = list.getByRole('radio', { name: 'Select node Orders' })
  const connection = list.getByText('Orders → Payments', { exact: true })
  await expect(connection).toBeVisible()
  await page.getByLabel('List connections').uncheck()
  await expect(connection).toHaveCount(0)
  await list.getByRole('searchbox').fill('shop')
  await orders.focus()
  await page.keyboard.press('Enter')
  const selected = page.getByLabel('Selected items')
  await expect(selected).toHaveText('orders')
  await expect(orders).toBeChecked()
  await page
    .getByRole('group', { name: 'Service map' })
    .click({ position: { x: 4, y: 4 } })
  await expect(selected).toHaveText('None')
  await expect(orders).not.toBeChecked()
})
