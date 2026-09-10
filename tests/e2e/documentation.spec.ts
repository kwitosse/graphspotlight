import { expect, test } from '@playwright/test'

test.describe('documentation adoption journey', () => {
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
      path: testInfo.outputPath('landing-desktop.png'),
      fullPage: true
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
    const search = page.getByRole('textbox')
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
    await menu.click()
    await page.screenshot({ path: testInfo.outputPath('docs-mobile.png') })
  })
})
