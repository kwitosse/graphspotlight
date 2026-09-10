import { expect, test } from '@playwright/test'

test.describe('documentation adoption journey', () => {
  test('copies a runnable setup command from the guide', async ({
    page,
    context
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.goto('/docs/getting-started/vanilla.html')
    const block = page.locator('.vp-doc div.language-bash').first()
    const code = await block.locator('code').innerText()
    await block.hover()
    await block.locator('button.copy').click()
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(code)
    expect(code).toContain('pnpm')
  })

  test('explorer guide leads to an inspectable dependency', async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/docs/guides/dependency-explorer.html')
    await page.locator('.vp-doc a[href*="/react/explorer"]').first().click()
    await expect(
      page.getByRole('heading', { name: 'Dependency explorer' })
    ).toBeVisible()
    await page.getByLabel('Find a component', { exact: true }).fill('orders')
    await page
      .locator('.component-list')
      .getByRole('button', { name: /^Orders/ })
      .click()
    await page
      .getByRole('button', {
        name: 'Inspect connection to Payments',
        exact: true
      })
      .click()
    await expect(page.getByLabel('Selection details')).toContainText(
      'Authorize a payment'
    )
    await expect(page.locator('canvas')).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('dependency-explorer.png')
    })
  })

  test('opens rendered guides from the landing page and reaches a live example', async ({
    page
  }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/gallery/')
    await expect(page.locator('#hero-graph')).toHaveAttribute(
      'data-ready',
      'true'
    )
    await page.screenshot({
      path: testInfo.outputPath('landing-desktop.png')
    })
    await page.locator('a[href*="docs/getting-started/"]').first().click()
    await expect(page).toHaveURL(/\/docs\/getting-started\/(?:index.html)?$/)
    await expect(page.locator('.vp-doc h1')).toBeVisible()

    await page.locator('.vp-doc a[href*="vanilla"]').first().click()
    await expect(page).toHaveURL(/\/docs\/getting-started\/vanilla(?:\.html)?$/)
    await expect(page.locator('.vp-doc')).toContainText('createGraphEngine')
    await page.screenshot({ path: testInfo.outputPath('guide-desktop.png') })
    await expect(
      page.locator('.vp-doc div[class*="language-"]').first()
    ).toBeVisible()

    await page.locator('.vp-doc a[href*="/vanilla/basic"]').first().click()
    await expect(page).toHaveURL(/\/vanilla\/basic\/(?:index.html)?$/)
    await expect(page.locator('canvas').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('search finds troubleshooting content and opens the result', async ({
    page
  }) => {
    await page.goto('/docs/')
    await page
      .getByRole('button', { name: /search/i })
      .first()
      .click()
    const search = page.getByRole('searchbox')
    await expect(search).toBeVisible()
    await search.fill('troubleshooting')
    const result = page.locator('.VPLocalSearchBox a[href*="troubleshooting"]')
    await expect(result.first()).toBeVisible()
    await result.first().click()
    await expect(page).toHaveURL(/\/docs\/troubleshooting(?:\.html)?(?:#.*)?$/)
    await expect(page.locator('.vp-doc h1')).toBeVisible()
  })

  test('example catalog connects a working demo with source and API reference', async ({
    page,
    request
  }) => {
    await page.goto('/docs/examples/')
    await expect(page.locator('.vp-doc h1')).toBeVisible()
    const source = page.locator('.vp-doc a[href*="/source/"]').first()
    const sourceHref = await source.getAttribute('href')
    expect(sourceHref).toBeTruthy()
    const response = await request.get(new URL(sourceHref!, page.url()).href)
    expect(response.status()).toBe(200)
    expect(await response.text()).toMatch(/import /)
    await page.locator('a[href*="/docs/api/reference/"]').first().click()
    await expect(page).toHaveURL(/\/docs\/api\/reference\/(?:index.html)?$/)
    await expect(page.locator('body')).toContainText('@graphora/engine')
  })

  test('mobile docs navigation stays usable without page overflow', async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/docs/getting-started/react.html')
    await expect(page.locator('.vp-doc h1')).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1
      )
    ).toBe(true)
    const menu = page.getByRole('button', { name: /menu/i }).first()
    await expect(menu).toBeVisible()
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    await page
      .locator('#VPSidebarNav')
      .getByRole('link', { name: 'Troubleshooting', exact: true })
      .click()
    await expect(page.locator('.vp-doc h1')).toHaveText('Troubleshooting')
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.VPBackdrop')).toBeHidden()
    await page.screenshot({
      path: testInfo.outputPath('docs-mobile.png'),
      animations: 'disabled'
    })
  })
})
