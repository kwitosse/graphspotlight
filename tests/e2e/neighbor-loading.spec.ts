import { expect, test } from '@playwright/test'

test('neighbor loading exposes error, retry and cancel while retaining the mounted graph', async ({
  page
}) => {
  await page.goto('/vanilla/data-roundtrip/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const canvas = page.locator('#graph canvas')
  await canvas.evaluate((element) =>
    element.setAttribute('data-original', 'true')
  )
  await page.getByLabel('Fail next neighbor request').check()
  await page
    .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    .click()
  await expect(page.locator('#neighbor-status')).toContainText(
    'Loading Gateway neighbors'
  )
  await expect(page.locator('#neighbor-status')).toContainText(
    'Demo transport failed'
  )
  await page
    .getByRole('button', { name: 'Retry neighbors', exact: true })
    .click()
  await expect(page.locator('#neighbor-status')).toContainText(
    'Loaded 1 new services'
  )
  await expect(canvas).toHaveAttribute('data-original', 'true')
  const before = await canvas.screenshot()
  await page
    .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Cancel neighbors', exact: true })
    .click()
  await expect(page.locator('#neighbor-status')).toContainText(
    'Neighbor request cancelled'
  )
  expect((await canvas.screenshot()).equals(before)).toBe(true)
})
