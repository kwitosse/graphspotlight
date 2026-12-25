import { expect, test } from '@playwright/test'

test('org-chart gets narrower with stacked leaves', async ({ page }) => {
  await page.goto('/storybook/iframe.html?id=org-chart--arrange-a-company')
  const status = page.getByRole('status')
  const width = async (choice: string) => {
    const before = await status.textContent()
    await page.getByLabel(choice, { exact: true }).check()
    await expect(status).not.toHaveText(before!)
    return Number.parseInt((await status.textContent())!)
  }
  await expect(status).toHaveText(/units wide/)
  const row = await width('One row')
  const stacked = await width('Stacked')
  expect(stacked).toBeLessThan(row / 2)
  expect(await width('Stacked, 4 per column')).toBeGreaterThan(stacked)
  await width('Even rings')
  await width('Rings by team')
})
