import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// The specs follow whatever posts are published instead of naming one.
test('opens a post from the shared navigation and moves between posts', async ({
  page
}) => {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Primary' })
    .getByRole('link', { name: 'Blog', exact: true })
    .click()
  await expect(page).toHaveURL('/blog/')
  const current = page
    .getByRole('navigation', { name: 'Primary' })
    .locator('[aria-current]')
  await expect(current).toHaveText('Blog')
  await expect(current).toHaveAttribute('aria-current', 'page')

  const titles = page.locator('.blog-list h2 a')
  const title = (await titles.first().textContent())!
  await titles.first().click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(page).toHaveTitle(title + ' | GraphSpotlight')
  await expect(current).toHaveAttribute('aria-current', 'location')
  const older = page.locator('.post-end a[rel="prev"]')
  if (await older.count()) {
    await older.click()
    await page.locator('.post-end a[rel="next"]').click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
  }
  await page.getByRole('link', { name: 'All posts' }).click()
  await expect(page).toHaveURL('/blog/')
})

test('serves a feed entry and a social picture for every post', async ({
  page,
  request
}) => {
  await page.goto('/blog/')
  const routes = await page
    .locator('.blog-list h2 a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')!))
  const feed = await (await request.get('/blog/feed.xml')).text()
  expect(feed.match(/<entry>/g)).toHaveLength(routes.length)
  for (const route of routes) {
    expect(feed).toContain(route + '</id>')
    await page.goto(route)
    const image = await page
      .locator('meta[property="og:image"]')
      .getAttribute('content')
    const response = await request.get(new URL(image!).pathname)
    expect(response.headers()['content-type']).toBe('image/png')
  }
})

test('copies the code of a post', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Reads the clipboard')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/blog/')
  await page.locator('.blog-list h2 a').first().click()
  const block = page.locator('.post-code').first()
  await block.getByRole('button', { name: /^Copy/ }).click()
  await expect(page.locator('body > [role="status"]')).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await block.locator('code').textContent()
  )
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`every page fits a phone and passes axe in ${colorScheme} mode`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 320, height: 700 })
    await page.goto('/blog/')
    const routes = await page
      .locator('.blog-list h2 a')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')!))
    for (const route of ['/blog/', ...routes]) {
      await page.goto(route)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route
      ).toBe(320)
      const { violations } = await new AxeBuilder({ page })
        // Demos are separate pages.
        .exclude('iframe')
        .analyze()
      expect(violations.map(({ id, nodes }) => [id, nodes[0].html])).toEqual([])
    }
  })
}

test('reads without JavaScript in the system appearance', async ({
  browser,
  baseURL
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    colorScheme: 'dark'
  })
  const page = await context.newPage()
  await page.goto('/blog/')
  await page.locator('.blog-list h2 a').first().click()
  await expect(page.locator('html')).toHaveCSS(
    'background-color',
    'rgb(10, 16, 32)'
  )
  await expect(page.locator('.post-body p').first()).toBeVisible()
  await expect(page.locator('#appearance')).toBeHidden()
  await expect(page.locator('[data-copy]').first()).toBeHidden()
  await context.close()
})
