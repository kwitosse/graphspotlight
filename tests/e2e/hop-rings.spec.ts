import { expect, test } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

test('opens hop rings from the gallery and copies the executable recipe', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto('/gallery/?q=hop+rings#examples')
  const card = page.locator('[data-example-id="vanilla-hop-rings"]')
  await card.getByRole('link', { name: /open example/i }).click()
  await expect(
    page.getByRole('heading', { name: 'Explore hop distances' })
  ).toBeVisible()
  const canvas = page.locator('#graph canvas')
  const pixels = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const route = page.getByLabel('Route edge IDs')
  const status = page.locator('#route-status')
  await expect(canvas).toBeVisible()
  await expect(status).toHaveText(
    '3 hops · Gateway → Catalog → Dispatch → Warehouse'
  )
  await expect(route.getByRole('listitem')).toHaveText([
    'catalog-primary',
    'dispatch-request',
    'stock-request'
  ])

  const initialPixels = await pixels()
  await page.getByLabel('Destination service').selectOption('audit')
  await expect(status).toHaveText(
    'Audit is unreachable from Gateway along outgoing links.'
  )
  await expect(route).toBeHidden()
  await expect.poll(pixels).not.toBe(initialPixels)
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect.poll(pixels).toBe(initialPixels)

  await page.goBack()
  await card.getByRole('link', { name: /view source/i }).click()
  await page.getByRole('button', { name: 'Copy source' }).click()
  const recipe = await page.request.get(
    '/source/examples/vanilla/hop-rings/src/recipe.ts'
  )
  expect(recipe.ok()).toBe(true)
  // The source viewer copies its displayed lines without the final newline.
  await expect
    .poll(() => readClipboard(page, browserName))
    .toBe((await recipe.text()).replace(/\n$/, ''))
})

test('supports keyboard rerooting, legend and reset on a narrow reduced-motion viewport', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 750 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/vanilla/hop-rings/index.html')
  const start = page.getByLabel('Start service')
  const target = page.getByLabel('Destination service')
  const status = page.locator('#route-status')
  const reset = page.getByRole('button', { name: 'Reset', exact: true })
  const legend = page.locator('summary', { hasText: 'Ring legend' })

  await start.press('End')
  await expect(start).toBeFocused()
  expect(
    await start.evaluate((element) => getComputedStyle(element).outlineStyle)
  ).toBe('solid')
  await expect(status).toHaveText('1 hop · Audit → Warehouse')
  await expect(page.locator('#ring-members')).toContainText('Unreachable')
  await page.keyboard.press('Tab')
  await expect(target).toBeFocused()
  await target.press('End')
  await expect(status).toHaveText('0 hops · Audit')
  await page.keyboard.press('Tab')
  await expect(reset).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(start).toHaveValue('gateway')
  await expect(target).toHaveValue('warehouse')
  await expect(status).toContainText('3 hops')
  await expect(
    page
      .locator('#graph')
      .evaluate((element) => element.getAnimations({ subtree: true }).length)
  ).resolves.toBe(0)

  await page.keyboard.press('Tab')
  await expect(legend).toBeFocused()
  expect(
    await legend.evaluate((element) => getComputedStyle(element).outlineStyle)
  ).toBe('solid')
  await page.keyboard.press('Enter')
  await expect(page.locator('#ring-members')).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(page.locator('#ring-members')).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320)
})
