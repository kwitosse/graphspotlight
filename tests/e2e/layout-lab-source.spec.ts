import { expect, test } from '@playwright/test'

test('changes framework and scrolls long source without losing the active preview', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 830 })
  await page.goto('/vanilla/layout-lab/index.html')
  await page.getByLabel('Hold anchor in place').check()
  await page.getByLabel('Link distance').selectOption('185')
  await page.getByRole('button', { name: 'Load neighbors' }).click()
  await page.getByLabel('Preview mode').selectOption('new')
  await page.getByRole('button', { name: 'Compare and preview' }).click()
  await expect(page.locator('#status')).toContainText(
    'Previewing New nodes only'
  )
  const graph = page.locator('#graph')
  const before = await graph.getAttribute('data-layout-state')
  const disclosure = page.getByText('Source and reproducible recipe', {
    exact: true
  })
  await disclosure.focus()
  await page.keyboard.press('Enter')
  const source = page.getByLabel('Recipe source')
  await expect(source).toContainText("from '@graphspotlight/engine'")
  await expect(source).toContainText('"spacing": 185')
  await page.getByLabel('Framework').selectOption('react')
  await expect(source).toContainText("from '@graphspotlight/react'")
  await source.focus()
  await page.keyboard.press('PageDown')
  await expect
    .poll(() => source.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  await disclosure.click()
  await expect(
    page.getByRole('button', { name: 'Apply', exact: true })
  ).toBeEnabled()
  await expect(graph).toHaveAttribute('data-layout-state', before!)
})
