import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
// GRAPHORA_INSPECTOR_DIRECT=1 supports a direct Vite preview without a site build.
const path =
  process.env.GRAPHORA_INSPECTOR_DIRECT === '1'
    ? '/'
    : '/vanilla/integration-inspector/index.html'
test('live inspector explains actions, preserves failed view semantics and previews local export', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  await expect(page.locator('#graph canvas')).toBeVisible()
  await expect(page.locator('#summary')).toContainText('recording disabled')
  await page
    .getByRole('button', { name: 'Enable recording', exact: true })
    .focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Apply filter', exact: true }).click()
  await expect(page.locator('#filter-proof')).toContainText(
    'current. Last attempt: committed'
  )
  await expect(page.locator('#summary')).toContainText(
    'View current: 2 nodes / 1 edges'
  )
  await page.getByRole('button', { name: 'Apply competing fills' }).click()
  await expect(page.locator('#fill-proof')).toContainText('blue → amber')
  await page.getByRole('button', { name: 'Try failing filter' }).click()
  await expect(page.locator('#filter-proof')).toContainText(
    'Last attempt: failed'
  )
  await expect(page.locator('#summary')).toContainText('View current')
  await page.getByRole('button', { name: 'Try failing fill' }).click()
  await expect(page.locator('#fill-proof')).toContainText(
    'historical. Last attempt: failed'
  )
  await page.getByRole('button', { name: 'Start pending layout' }).click()
  await expect(page.locator('#layouts')).toContainText(
    'pending; reason unavailable; correlated true'
  )
  await page.locator('#scenario').selectOption('superseded')
  await page.getByRole('button', { name: 'Run layout', exact: true }).click()
  await expect(page.locator('#layouts')).toContainText('reason superseded')
  await page.getByRole('button', { name: 'Make view stale' }).click()
  await expect(page.locator('#summary')).toContainText('View stale')
  await page.getByRole('button', { name: 'Recover view' }).click()
  await page
    .getByRole('button', { name: 'Run separate support reproduction' })
    .click()
  await expect(page.locator('#repro-status')).toContainText(
    'completed; five correlated scenarios'
  )
  await page.getByRole('button', { name: 'Preview local JSON' }).click()
  const visiblePreview = await page.locator('#packet').innerText()
  const packet = JSON.parse(visiblePreview)
  expect(packet.inspector.schema).toBe('graphora-integration-inspector/v1')
  expect(packet.separateReproduction.scenarios).toHaveLength(5)
  expect(JSON.stringify(packet)).not.toContain('PRIVATE-SENTINEL')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download previewed JSON' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe(
    'graphora-integration-inspector.json'
  )
  const downloadedPath = await download.path()
  expect(downloadedPath).not.toBeNull()
  const downloadedBytes = await readFile(downloadedPath!, 'utf8')
  expect(downloadedBytes).toBe(visiblePreview)
  expect(downloadedBytes).not.toContain('PRIVATE-SENTINEL')
  expect(downloadedBytes).not.toContain('user:password')
  await page
    .getByRole('button', { name: 'Destroy engine', exact: true })
    .click()
  await expect(page.locator('#summary')).toContainText('Engine destroyed')
  await page.getByRole('button', { name: 'Read once' }).click()
  expect(errors).toEqual([])
})
test('fits mobile width and inspector disposal leaves the live engine usable', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(path)
  await page
    .getByRole('button', { name: 'Enable recording', exact: true })
    .click()
  await page.getByRole('button', { name: 'Dispose inspector' }).click()
  await expect(page.locator('#summary')).toContainText('inspector disposed')
  await page.getByRole('button', { name: 'Apply filter', exact: true }).click()
  await expect(page.locator('#notice')).toContainText('finished')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  expect(
    await page.locator('#graph').evaluate((element) => element.clientWidth)
  ).toBeLessThanOrEqual(390)
  await page
    .getByRole('button', { name: 'Destroy engine', exact: true })
    .click()
  await expect(page.locator('#summary')).toContainText('Scalars historical')
  await expect(page.locator('#summary')).toContainText('Engine destroyed now')
  await expect(
    page.getByRole('button', { name: 'Apply filter', exact: true })
  ).toBeDisabled()
  await page.getByRole('button', { name: 'Read once' }).click()
  await expect(
    page.getByRole('button', { name: 'Apply filter', exact: true })
  ).toBeDisabled()
})
