import { expect, test, type Page, type Locator } from '@playwright/test'

async function visibleFocus(target: Locator): Promise<void> {
  await expect(target).toBeFocused()
  await expect(target).toBeInViewport()
  const outline = await target.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      width: Number.parseFloat(style.outlineWidth),
      style: style.outlineStyle
    }
  })
  expect(outline.width).toBeGreaterThan(0)
  expect(outline.style).not.toBe('none')
}

async function activate(page: Page, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true })
  await button.focus()
  await page.keyboard.press('Enter')
}

async function invalidImport(page: Page): Promise<void> {
  await page.goto('/vanilla/csv-import/')
  await page.getByLabel('Separator', { exact: true }).selectOption('json')
  await page.getByLabel('Graph JSON').fill(
    JSON.stringify({
      nodes: [{ id: 'present' }],
      edges: [{ source: 'present', target: 'missing' }]
    })
  )
  await activate(page, 'Import graph')
  await expect(page.locator('#issues')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Retry', exact: true })
  ).toBeEnabled()
}

for (const width of [1440, 390]) {
  test.describe(`website keyboard recovery at ${String(width)}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    })

    test('first Tab skips the landing navigation to example search', async ({
      page
    }) => {
      await page.goto('/')
      await expect(page).toHaveURL(/\/gallery\/$/)
      await expect(
        page.getByRole('searchbox', { name: 'Search examples', exact: true })
      ).toBeVisible()
      await page.keyboard.press('Tab')
      const skip = page.getByRole('link', {
        name: 'Skip to example search',
        exact: true
      })
      await visibleFocus(skip)
      await expect(skip).toBeInViewport()
      await page.keyboard.press('Enter')
      await expect(
        page.getByRole('searchbox', { name: 'Search examples', exact: true })
      ).toBeFocused()
      await expect(page.locator('#examples-result-count')).toContainText(
        'example'
      )
      await page.keyboard.press('Tab')
      await expect(skip).not.toBeFocused()
    })

    test('clearing no results returns focus to component search', async ({
      page
    }) => {
      await page.goto('/react/explorer/')
      const search = page.getByRole('searchbox', {
        name: 'Find a component',
        exact: true
      })
      await search.fill('no-such-component')
      await activate(page, 'Clear search and filters')
      await visibleFocus(search)
      await expect(search).toHaveValue('')
      await expect(page.locator('.component-list button')).toHaveCount(12)
    })

    test('restoring hidden components returns focus to component search', async ({
      page
    }) => {
      await page.goto('/react/explorer/')
      for (const name of ['Service', 'Client', 'Data store', 'Messaging'])
        await page.getByRole('checkbox', { name, exact: true }).uncheck()
      await activate(page, 'Show all components')
      await expect(
        page.getByRole('searchbox', { name: 'Find a component', exact: true })
      ).toBeFocused()
      await expect(page.locator('.canvas-footer')).toContainText(
        '12 components · 19 connections'
      )
    })

    test('clearing selection returns focus to the persistent details region', async ({
      page
    }) => {
      await page.goto('/react/explorer/')
      await activate(page, 'Explore Orders')
      await expect(
        page.getByRole('heading', { name: 'Orders', exact: true })
      ).toBeVisible()
      await activate(page, 'Clear selection')
      await expect(
        page.getByRole('complementary', {
          name: 'Selection details',
          exact: true
        })
      ).toBeFocused()
      await expect(
        page.getByRole('heading', { name: 'Follow a dependency', exact: true })
      ).toBeVisible()
      await page.keyboard.press('Tab')
      if (width <= 1150)
        await expect(
          page.getByRole('link', { name: 'Back to graph', exact: true })
        ).toBeFocused()
      else
        await expect(
          page.getByRole('button', { name: 'Explore Orders', exact: true })
        ).toBeFocused()
    })

    test('clearing a path highlight returns focus to the trace control', async ({
      page
    }) => {
      await page.goto('/react/explorer/')
      await page
        .locator('summary')
        .filter({ hasText: 'Trace a path' })
        .press('Enter')
      await activate(page, 'Show directed path')
      await activate(page, 'Clear highlight')
      const trace = page.locator('summary').filter({ hasText: 'Trace a path' })
      await visibleFocus(trace)
      await expect(
        page.getByRole('button', { name: 'Clear highlight', exact: true })
      ).toHaveCount(0)
    })

    test('import rejection announces its concrete diagnostic in the live status', async ({
      page
    }) => {
      await invalidImport(page)
      const reason = await page.locator('#issues li').first().textContent()
      expect(reason).toBeTruthy()
      await expect(page.locator('#status')).toContainText(reason!)
      await expect(page.locator('#status')).toContainText(
        'Current graph retained'
      )
    })

    test('retry hands focus to the persistent import action', async ({
      page
    }) => {
      await invalidImport(page)
      await activate(page, 'Retry')
      await expect(page.locator('#issues')).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Import graph', exact: true })
      ).toBeFocused()
    })
  })
}
