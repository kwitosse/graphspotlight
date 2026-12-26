import { expect, test } from '@playwright/test'

test('k-core layer switch updates the graph and its text equivalent', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('/storybook/iframe.html?id=k-core--compare-layers')
  const layer = page.getByRole('combobox', {
    name: 'Minimum core number',
    exact: true
  })
  const status = page.getByRole('status')
  const members = page
    .getByRole('list', { name: 'Visible services and core numbers' })
    .getByRole('listitem')
  const canvas = page
    .getByRole('group', { name: 'Service graph by minimum core number' })
    .locator('canvas')
  const bitmap = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  await expect(status).toHaveText('6 services in the 0-core.')
  await expect(members).toHaveText([
    'Gateway · core 2',
    'Orders · core 2',
    'Stock · core 2',
    'Relay · core 1',
    'Archive · core 1',
    'Spare · core 0'
  ])
  await expect(canvas).toBeVisible()
  // The canvas is visible before its first picture is complete.
  let overview = ''
  await expect(async () => {
    const last = overview
    overview = await bitmap()
    expect(overview).toBe(last)
  }).toPass({ intervals: [200] })

  await layer.selectOption('1')
  await expect(status).toHaveText('5 services in the 1-core.')
  await expect(members.filter({ hasText: 'Spare' })).toHaveCount(0)
  await expect.poll(bitmap).not.toBe(overview)
  await layer.press('End')
  await expect(status).toHaveText('3 services in the 2-core.')
  await expect(members).toHaveText([
    'Gateway · core 2',
    'Orders · core 2',
    'Stock · core 2'
  ])
  await layer.press('Home')
  await expect(status).toHaveText('6 services in the 0-core.')
  await expect.poll(bitmap).toBe(overview)

  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText('analyzeKCore')
})
