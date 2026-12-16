import { test, expect } from '@playwright/test'

const water = '/storybook/?path=/story/visuals-demos--vanilla-waterpipe'

test('navigation and search keep the graph and its controls within a narrow screen', async ({
  browser
}) => {
  for (const [width, height, colorScheme] of [
    [320, 640, 'light'],
    [390, 844, 'dark']
  ] as const) {
    const page = await browser.newPage({
      viewport: { width, height },
      colorScheme,
      hasTouch: true
    })
    try {
      const frame = page.frameLocator('#storybook-preview-iframe')
      await page.goto(water)
      const canvas = frame.locator('.graph-lab-canvas canvas').first()
      await expect(canvas).toBeInViewport({ ratio: 0.98 })
      await expect(page.locator('html')).toHaveAttribute(
        'data-graphora-theme',
        colorScheme
      )
      const range = frame.getByRole('slider', { name: /^Utilization/ })
      await expect(range).toBeInViewport()
      await range.tap({ position: { x: 32, y: 12 } })
      await expect(
        frame.getByLabel('Orders to Payments utilization')
      ).not.toHaveText('72%')
      await frame.getByRole('button', { name: 'Reset graph' }).tap()
      await expect(
        frame.getByLabel('Orders to Payments utilization')
      ).toHaveText('72%')
      await page.getByRole('button', { name: 'Open navigation menu' }).tap()
      await expect(
        page.locator('#storybook-explorer-searchfield')
      ).toBeVisible()
      await page.goto(
        '/storybook/?path=/story/visuals-demos--vanilla-node-shapes'
      )
      const nested = frame.frameLocator('.catalog-frame')
      await expect(nested.locator('canvas').first()).toBeInViewport()
      await nested
        .getByRole('button', { name: 'Custom visuals', exact: true })
        .tap()
      for (const document of page.frames()) {
        expect(
          await document.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth
          )
        ).toBe(true)
      }
      await frame.getByRole('link', { name: 'Related API' }).tap()
      await expect(
        frame
          .getByRole('link', { name: 'Give nodes shapes, icons and badges' })
          .first()
      ).toBeVisible()
      await expect(frame.locator('.api-results > li').first()).toBeVisible()
      expect(
        await frame.locator('html').evaluate((el) => el.scrollWidth)
      ).toBeLessThanOrEqual(width)
    } finally {
      await page.close()
    }
  }
})

test('copy the edited Waterpipe example and its API evidence from the catalog', async ({
  page,
  context
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/storybook/')
  const frame = page.frameLocator('#storybook-preview-iframe')
  await frame
    .getByRole('searchbox', { name: 'Search examples by task or feature' })
    .fill('Kantenbreite')
  await frame
    .getByRole('link', { name: 'Show how busy a link is' })
    .press('Enter')
  await expect(page).toHaveURL(water)
  const slider = frame.getByRole('slider', { name: /Maximum width/ })
  await slider.press('End')
  await expect(slider).toBeFocused()
  await frame
    .getByText('Waterpipe configuration', { exact: true })
    .press('Enter')
  const copy = frame.getByRole('button', { name: 'Copy code' })
  await copy.press('Enter')
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  await expect.poll(clipboard).toContain('width: 28')
  await frame.getByRole('link', { name: 'Related API' }).press('Enter')
  await expect(frame.getByLabel('Public symbol or member')).toHaveValue(
    'createWaterpipeEdgeVisual'
  )
  const evidence = await frame
    .locator('.api-results pre code')
    .first()
    .innerText()
  expect(evidence).toContain('createWaterpipeEdgeVisual')
  await copy.first().press('Enter')
  await expect.poll(clipboard).toBe(evidence)
  await frame.getByLabel('Appearance').selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
})
