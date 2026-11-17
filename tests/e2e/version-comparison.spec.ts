import { expect, test } from '@playwright/test'

test('source revisions explain removed, changed and moved-only items with keyboard-accessible provenance', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/version-comparison/')
  await expect(page.locator('canvas')).toHaveCount(2)
  await expect(page.locator('#summary')).toHaveText(
    '1 added, 1 removed, 1 changed nodes; 1 moved. 1 added, 0 removed, 1 changed edges.'
  )
  const versions = await page.locator('body').getAttribute('data-versions')
  const monitor = page.locator('#changes li[data-id="monitor"]')
  await expect(monitor).toHaveAttribute('data-status', 'unchanged')
  await expect(monitor).toContainText('position changed')
  await expect(page.locator('#changes li[data-id="storage"]')).toContainText(
    'changed (target)'
  )
  await expect(page.locator('#changes li[data-id="archive"]')).toContainText(
    'removed'
  )
  const removed = page.getByRole('button', {
    name: 'node Archive: removed',
    exact: true
  })
  await removed.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#focused')).toHaveText('node Archive: before')
  let focus = JSON.parse(
    (await page.locator('body').getAttribute('data-focus'))!
  )
  expect(focus[0].focusedNodeId).toBe('archive')
  expect(focus[1].focusedNodeId).toBeNull()
  await page
    .getByRole('button', { name: 'node Workers: changed (label)', exact: true })
    .click()
  await expect(page.locator('#focused')).toHaveText(
    'node Workers: before and after'
  )
  focus = JSON.parse((await page.locator('body').getAttribute('data-focus'))!)
  expect(
    focus.map((value: { focusedNodeId: string }) => value.focusedNodeId)
  ).toEqual(['worker', 'worker'])
  await page.getByRole('checkbox', { name: 'Include unchanged items' }).check()
  await expect(
    page.getByRole('button', { name: 'node API: unchanged', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Compare again', exact: true }).click()
  await expect(page.locator('body')).toHaveAttribute('data-versions', versions!)
  expect(errors).toEqual([])
})
