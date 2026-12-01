import { expect, test } from '@playwright/test'

test('connection revision rejects a busy gesture and stale plan, and cancels label editing', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=connection-workbench--verify-ports&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  await action('Try a concurrent connection')
  await expect(report).toContainText('"reason": "busy"')
  await action('Connect spare uplink to backup')
  await expect(report).toContainText('"committed": "create"')
  await action('Try a stale reconnection')
  await expect(report).toContainText('"rejected": "stale"')
  await action('Rename backup')
  await expect(page.getByRole('textbox')).toBeVisible()
  await page.getByRole('textbox').fill('Uncommitted rename')
  await action('Cancel label edit')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(report).toContainText('"cancelledLabel": true')
})
