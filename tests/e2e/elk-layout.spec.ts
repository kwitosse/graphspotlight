import { expect, test } from '@playwright/test'

test('ELK Layered runs in a real Worker and commits routed measured layouts', async ({
  page
}) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  const workers: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))

  await page.goto('/vanilla/elk-layout/')
  const status = page.locator('#layout-status')
  await expect(status).toHaveAttribute('data-ready', 'true', {
    timeout: 20_000
  })
  await expect(status).toHaveAttribute('data-layout', 'hierarchical')
  expect(workers).toEqual([])
  await page.getByRole('button', { name: 'Route cards with ELK' }).click()
  await expect(status).toHaveAttribute('data-layout', 'elk-layered')
  await expect(status).toHaveText(
    'ELK Layered · 12 measured boxes · 17 orthogonal routes'
  )
  expect(workers.some((url) => /elk\.worker-[\w-]+\.js$/.test(url))).toBe(true)
  await expect(page.locator('#metric-start')).toHaveText(/\d+(\.\d)? ms/)
  await expect(page.locator('#metric-payload')).toHaveText(
    /\d+\.\d KB \/ \d+\.\d KB/
  )

  await page.locator('#routing').selectOption('polyline')
  await expect(status).toHaveAttribute('data-routing', 'polyline')
  await expect(status).toHaveText(
    'ELK Layered · 12 measured boxes · 17 polyline routes'
  )

  await page.getByRole('button', { name: 'Directed hierarchy' }).click()
  await expect(status).toHaveAttribute('data-layout', 'hierarchical')
  // Keeping the quality checks in their frame leads three edges around cards.
  await expect(status).toHaveAttribute('data-routes', '3')
  await expect(page.locator('#metric-dagre')).toHaveText(/\d+(\.\d)? ms/)

  await page.getByRole('button', { name: 'Check a pinned node' }).click()
  await expect(status).toHaveAttribute('data-preflight', 'unsupported')
  await expect(status).toContainText('cannot keep exact pins')
  await expect(status).toHaveAttribute('data-layout', 'hierarchical')

  await page.getByRole('button', { name: 'Radial neighborhood' }).click()
  await expect(status).toContainText('Hop distance from Compile')
  await page.getByLabel('Focus').selectOption('prod')
  await expect(status).toContainText('Hop distance from Production')
  await expect(status).toHaveAttribute('data-routes', '0')
  await page.getByLabel('Quality checks frame').uncheck()
  await page.getByRole('button', { name: 'Route cards with ELK' }).click()
  await expect(status).toHaveAttribute('data-routes', '17')
  expect(workers).toHaveLength(1)
  expect(errors).toEqual([])
})
