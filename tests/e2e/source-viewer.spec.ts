import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard'

const explorerSource = readFileSync(
  new URL('../../examples/react/explorer/src/main.tsx', import.meta.url),
  'utf8'
)

test('example → readable source → copy → back to the live example', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto('/react/explorer/index.html')
  await page
    .getByRole('navigation', { name: 'Example documentation' })
    .getByRole('link', { name: 'View source' })
    .click()
  await expect(page).toHaveURL(
    /\/source\/examples\/react\/explorer\/src\/main\.tsx\.html$/
  )
  await expect(page).toHaveTitle('main.tsx · GraphSpotlight source')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('main.tsx')

  const code = page.locator('.source-code code')
  expect(await code.textContent()).toBe(explorerSource.replace(/\n$/, ''))
  // Highlighted tokens and one numbered line per source line.
  await expect(page.locator('.source-code .line')).toHaveCount(
    explorerSource.replace(/\n$/, '').split('\n').length
  )
  expect(
    await page.locator('.source-code [class*="sv-"]').count()
  ).toBeGreaterThan(100)

  await page.getByRole('button', { name: 'Copy source' }).click()
  await expect(page.getByRole('status')).toHaveText('Source copied.')
  expect(await readClipboard(page, browserName)).toBe(
    explorerSource.replace(/\n$/, '')
  )

  const raw = page.getByRole('link', { name: 'Raw file' })
  const rawResponse = await page.request.get(
    new URL((await raw.getAttribute('href'))!, page.url()).href
  )
  expect(await rawResponse.text()).toBe(explorerSource)

  await page
    .getByRole('link', { name: /Back to Explore service dependencies/ })
    .click()
  await expect(page).toHaveURL(/\/react\/explorer\/index\.html$/)
})

test('line anchors, wrapping and dark appearance on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/source/examples/react/explorer/src/main.tsx.html#L40')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  const background = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor
  )
  expect(background).toBe('rgb(10, 16, 32)')
  await expect(page.locator('#L40')).toBeInViewport()
  // Long lines scroll inside the code box, never the page.
  const pageFits = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  expect(await pageFits()).toBe(true)
  const codeBox = page.locator('.source-code')
  expect(
    await codeBox.evaluate((box) => box.scrollWidth > box.clientWidth)
  ).toBe(true)

  const wrap = page.getByRole('button', { name: 'Wrap lines' })
  await wrap.click()
  await expect(wrap).toHaveAttribute('aria-pressed', 'true')
  expect(
    await codeBox.evaluate((box) => box.scrollWidth <= box.clientWidth + 1)
  ).toBe(true)
  expect(await pageFits()).toBe(true)
})

test('supporting files link back to their example and docs links open the viewer', async ({
  page
}) => {
  await page.goto('/docs/guides/dependency-explorer.html')
  await page.getByRole('link', { name: 'app-owned mapping' }).click()
  await expect(page).toHaveURL(/workspace-data\.ts\.html$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'workspace-data.ts'
  )
  await expect(
    page.getByRole('link', { name: /Back to Explore service dependencies/ })
  ).toHaveAttribute('href', '/react/explorer/index.html')
  await expect(page.getByRole('link', { name: 'Guide' })).toHaveAttribute(
    'href',
    '/docs/guides/dependency-explorer.html'
  )
})

test('landing recipe shows the code of the React starter', async ({ page }) => {
  await page.goto('/')
  const code = page.locator('.recipe-card code')
  await code.scrollIntoViewIfNeeded()
  const starter = readFileSync(
    new URL('../../examples/starters/react/src/main.tsx', import.meta.url),
    'utf8'
  )
  const excerpt = (await code.textContent())!
  expect(starter).toContain(excerpt)
  expect(excerpt).toContain("from '@graphspotlight/react'")
  expect(excerpt).toContain('<Graph')
  // Highlighted at build time, so the page needs no highlighter.
  expect(
    await code.locator('span[style*="--shiki-light"]').count()
  ).toBeGreaterThan(10)
  await expect(
    page.getByRole('link', { name: 'Follow the React quickstart' })
  ).toHaveAttribute('href', './docs/getting-started/react.html')
})

test('source and API share appearance and keyboard navigation on a small phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/source/examples/react/explorer/src/main.tsx.html')
  const appearance = page.getByRole('combobox', { name: 'Appearance' })
  const siteMenu = page.getByRole('button', { name: 'Menu', exact: true })
  await expect(appearance).toBeHidden()
  await siteMenu.press('Enter')
  await expect(siteMenu).toHaveAttribute('aria-expanded', 'true')
  await appearance.selectOption('dark')
  // One dark code panel in both appearances.
  await expect(page.locator('.source-code')).toHaveCSS(
    'background-color',
    'rgb(19, 30, 52)'
  )
  await page.getByRole('link', { name: 'API', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'GraphSpotlight API'
  )
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await siteMenu.press('Enter')
  await expect(appearance).toHaveValue('dark')
  await page.keyboard.press('Escape')
  await expect(siteMenu).toBeFocused()
  await expect(siteMenu).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#site-menu')).toBeHidden()
  const menu = page.getByRole('button', { name: 'API menu', exact: true })
  await menu.press('Enter')
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  await page.getByRole('button', { name: 'Search' }).press('Enter')
  await expect(page.locator('#tsd-search-status')).toBeEmpty()
  await page.getByPlaceholder('Search API symbols').fill('createGraphEngine')
  await page
    .locator('#tsd-search-results')
    .getByText('createGraphEngine', { exact: true })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'createGraphEngine'
  )
  await siteMenu.click()
  await appearance.selectOption('system')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
})
