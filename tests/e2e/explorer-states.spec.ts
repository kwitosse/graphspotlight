import { expect, test } from '@playwright/test'

// VIS-12 / V14: startup, failed startup and graph errors stay readable and
// actionable instead of leaving an empty frame or a plain sentence.

test('shows a loading state while the app module is still downloading', async ({
  page
}) => {
  let release!: () => void
  const paused = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/react/explorer/assets/index-*.js', async (route) => {
    await paused
    await route.continue()
  })
  await page.goto('/react/explorer/', { waitUntil: 'commit' })
  const loading = page.locator('#root').getByRole('status')
  await expect(loading).toContainText('Loading the dependency explorer')
  await expect(loading.locator('.graph-spinner')).toBeVisible()
  release()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.explorer-boot')).toHaveCount(0)
})

test('turns a failed app module into a reload and guide offer', async ({
  page
}) => {
  await page.route('**/react/explorer/assets/index-*.js', (route) =>
    route.abort()
  )
  await page.goto('/react/explorer/')
  const failure = page.getByRole('alert')
  await expect(failure).toContainText('The dependency explorer could not start')
  await expect(
    failure.getByRole('button', { name: 'Reload page' })
  ).toBeVisible()
  await expect(
    failure.getByRole('link', { name: 'Read the guide' })
  ).toHaveAttribute('href', '/docs/guides/dependency-explorer.html')
  await expect(failure.locator('.graph-spinner')).toHaveCount(0)
})

test('reports a renderer failure prominently and keeps the rest usable', async ({
  page
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('/react/explorer/')
  const failure = page.getByRole('alert')
  await expect(failure).toContainText('The graph could not be displayed')
  await expect(failure).toContainText('requires a 2D canvas context')
  await expect(failure).toContainText('component list and connection table')
  await expect(page.getByText(/Arranging \d+ components/)).toHaveCount(0)
  // The component list still works while the canvas is unavailable.
  await page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  await failure.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
