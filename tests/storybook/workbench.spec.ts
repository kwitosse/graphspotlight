import { test, expect } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from '../e2e/support/clipboard.js'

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
      const canvas = frame.locator('.surface canvas').first()
      await expect(canvas).toBeInViewport({ ratio: 0.98 })
      await expect(page.locator('html')).toHaveAttribute(
        'data-graphora-theme',
        colorScheme
      )
      const range = frame.getByRole('slider', { name: 'Time of day' })
      const status = frame.locator('.example-stage .status')
      await expect(range).toBeInViewport()
      const evening = await status.innerText()
      await range.tap({ position: { x: 8, y: 12 } })
      await expect(status).not.toHaveText(evening)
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
        frame.getByRole('link', { name: 'Customize node shapes' }).first()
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

test('copy the Waterpipe example and its API evidence from the catalog', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto('/storybook/')
  const frame = page.frameLocator('#storybook-preview-iframe')
  await frame
    .getByRole('searchbox', { name: 'Search examples by task or feature' })
    .fill('Kantenbreite')
  await frame
    .getByRole('link', { name: 'Show link utilization' })
    .press('Enter')
  await expect(page).toHaveURL(water)
  const slider = frame.getByRole('slider', { name: 'Time of day' })
  await slider.press('Home')
  await expect(slider).toBeFocused()
  await expect(slider).toHaveValue('4')
  await frame.getByText('Show code', { exact: true }).press('Enter')
  const copy = frame.getByRole('button', { name: 'Copy code' })
  await copy.press('Enter')
  // Following a link replaces the preview frame, so look it up every time.
  const clipboard = () =>
    readClipboard(page.frame({ url: /iframe\.html/ })!, browserName)
  await expect.poll(clipboard).toContain('createWaterpipeEdgeVisual')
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
