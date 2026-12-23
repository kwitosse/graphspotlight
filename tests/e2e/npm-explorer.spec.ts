import { expect, test, type Page } from '@playwright/test'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

const path = '/react/npm-explorer/'
const packages: Record<string, Record<string, unknown>> = {
  app: {
    description: 'A small app',
    dependencies: { '@scope/router': '^1.0.0', logger: '^2.0.0' }
  },
  '@scope/router': { dependencies: { paths: '^3.0.0' } },
  logger: { deprecated: 'Use another logger.', dependencies: { paths: '*' } },
  paths: {}
}
const versions: Record<string, string> = {
  app: '1.2.0',
  '@scope/router': '1.0.4',
  logger: '2.1.0',
  paths: '3.3.3'
}

/** Answers for npm, so that the test needs no network. */
async function fakeNpm(page: Page) {
  const requests: string[] = []
  await page.route('https://registry.npmjs.org/**', async (route) => {
    const url = new URL(route.request().url())
    requests.push(url.pathname)
    const headers = { 'access-control-allow-origin': '*' }
    if (url.pathname === '/-/v1/search')
      return route.fulfill({
        headers,
        json: {
          objects: [{ package: { name: 'app', description: 'A small app' } }]
        }
      })
    const [name = '', version] = url.pathname
      .slice(1)
      .split('/')
      .map(decodeURIComponent)
    if (!packages[name])
      return route.fulfill({ status: 404, headers, json: 'Not Found' })
    if (!version)
      return route.fulfill({
        headers,
        json: { versions: { [versions[name]!]: packages[name] } }
      })
    return route.fulfill({
      headers,
      json: {
        name,
        version: versions[name],
        license: 'MIT',
        dist: { unpackedSize: 20_000 },
        ...packages[name]
      }
    })
  })
  return requests
}

test('shows a saved tree first, then a searched package', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const requests = await fakeNpm(page)
  await page.goto(path)
  const details = page.getByRole('region', { name: 'Details' })
  const graph = page.locator('.graph')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    /^create-react-app@/
  )
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  expect(requests).toEqual([])

  const search = page.getByRole('combobox', { name: 'Package name' })
  await search.fill('ap')
  await expect(
    page.getByRole('listbox', { name: 'Packages on npm' }).getByRole('option')
  ).toHaveCount(1)
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(graph).toHaveAttribute('aria-label', /app@1\.2\.0: 4 packages/)
  await expect(page).toHaveURL(/#package=app@1\.2\.0$/)

  await details.getByRole('button', { name: 'Deprecated 1' }).click()
  await details.getByRole('button', { name: 'logger@2.1.0' }).click()
  await expect(details).toContainText('Use another logger.')
  await details.getByRole('button', { name: 'paths' }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'paths@3.3.3'
  )
  await expect(details.getByRole('listitem').first()).toHaveText('app')
  await expect(page).toHaveURL(/&show=paths@3\.3\.3$/)

  await search.fill('missing-package')
  await search.press('Enter')
  await expect(page.getByRole('alert')).toContainText(
    'npm has no package called missing-package.'
  )
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(graph).toHaveAttribute('aria-label', /4 packages/)

  await page.goBack()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    /^create-react-app@/
  )
  expect(errors).toEqual([])
})

test('a shared link opens the same package and selection', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(page)
  await fakeNpm(page)
  await page.goto(`${path}#package=app@1.2.0&show=paths@3.3.3`)
  const heading = page
    .getByRole('region', { name: 'Details' })
    .getByRole('heading', { level: 2 })
  await expect(heading).toHaveText('paths@3.3.3')
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible()
  expect(await readClipboard(page)).toMatch(
    /\/react\/npm-explorer\/#package=app@1\.2\.0&show=paths@3\.3\.3$/
  )
})

test('fits a phone and works by touch', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true
  })
  const page = await context.newPage()
  await fakeNpm(page)
  await page.goto(path)
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.getByRole('combobox', { name: 'Package name' }).tap()
  await page.getByRole('option', { name: /^express/ }).tap()
  await expect(page.getByRole('alert')).toContainText('express')
  await context.close()
})
