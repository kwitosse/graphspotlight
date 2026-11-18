import { expect, test } from '@playwright/test'

// The fixture models static-file 404 delivery. It does not validate Nginx.
for (const missing of [
  '/missing-page',
  '/foo',
  '/a',
  '/abcdeapi/tasks.html',
  '/docs/guides/missing-page.html',
  '/docs/api/reference/functions/__missing_symbol__.html'
]) {
  test(`direct load, refresh and return from ${missing}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const response = await page.goto(missing)
    expect(response?.status()).toBe(404)
    await expect(page).toHaveURL(missing)
    const heading = page.getByRole('heading', {
      name: 'This page could not be found'
    })
    await expect(heading).toBeVisible()
    expect((await page.reload())?.status()).toBe(404)
    await expect(heading).toBeVisible()
    const recovery = page.getByRole('navigation', { name: 'Page recovery' })
    for (const [label, destination] of [
      ['Open documentation', '/docs/'],
      ['Find an API by task', '/docs/api/tasks.html'],
      ['Browse current API', '/docs/api/reference/index.html']
    ]) {
      await recovery.getByRole('link', { name: label, exact: true }).click()
      await expect(page).toHaveURL(destination)
      await page.goBack()
      await expect(page).toHaveURL(missing)
      await expect(heading).toBeVisible()
    }
    await expect(page.locator('.missing-page')).toContainText(
      'development preview'
    )
    await page
      .getByRole('link', { name: 'Check preview compatibility' })
      .click()
    await expect(page).toHaveURL(/releases.html#compatibility-expectations$/)
    await expect(
      page.getByRole('heading', {
        name: 'Compatibility expectations Permalink to "Compatibility expectations"',
        exact: true
      })
    ).toBeVisible()
    await page.goBack()
    await expect(heading).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('missing-page recovery remains usable without JavaScript on a narrow screen', async ({
  browser
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 }
  })
  const page = await context.newPage()
  await page.goto(`${test.info().project.use.baseURL}/docs/missing-page.html`)
  await expect(
    page.getByRole('heading', { name: 'This page could not be found' })
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Find an API by task', exact: true })
  ).toBeVisible()
  await page
    .getByRole('link', { name: 'Find an API by task', exact: true })
    .click()
  await expect(page).toHaveURL(/\/docs\/api\/tasks.html$/)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await context.close()
})
