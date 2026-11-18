import { expect, test } from '@playwright/test'

test('Docs 404 offers task search, current API and preview help', async ({
  page
}) => {
  await page.goto('/docs/404.html')
  await expect(
    page.getByRole('heading', { name: 'This page could not be found' })
  ).toBeVisible()
  const recovery = page.getByRole('navigation', { name: 'Page recovery' })
  await expect(
    recovery.getByRole('link', { name: 'Open documentation' })
  ).toHaveAttribute('href', '/docs/')
  await expect(
    recovery.getByRole('link', { name: 'Find an API by task' })
  ).toHaveAttribute('href', '/docs/api/tasks.html')
  await expect(
    recovery.getByRole('link', { name: 'Browse current API' })
  ).toHaveAttribute('href', '/docs/api/reference/index.html')
  await page.getByRole('link', { name: 'Check preview compatibility' }).click()
  await expect(page).toHaveURL(
    /\/docs\/releases.html#compatibility-expectations$/
  )
  await expect(
    page.getByRole('heading', {
      name: 'Compatibility expectations Permalink to "Compatibility expectations"',
      exact: true
    })
  ).toBeVisible()
  await page.goBack()
  await expect(
    page.getByRole('heading', { name: 'This page could not be found' })
  ).toBeVisible()
})
