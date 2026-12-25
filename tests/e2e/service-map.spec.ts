import { expect, test, type Page } from '@playwright/test'
import { firstPaint } from './support/paint.js'

function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  return errors
}

test('service map shows where failures start and which connection fills up', async ({
  page
}) => {
  const errors = watchErrors(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/react/service-map/')
  const details = page.getByRole('complementary', { name: 'Details' })
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'Most failures start at cards.example'
  )

  await page.getByText('Load', { exact: true }).click()
  const traffic = page.getByRole('slider', { name: 'Traffic' })
  const canvas = page.locator('.map canvas').first()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    'All connections within capacity'
  )
  const before = await canvas.screenshot()
  await traffic.fill('150')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText(
    '2 of 20 connections over capacity'
  )
  await expect
    .poll(async () => before.equals(await canvas.screenshot()))
    .toBe(false)

  await details.getByRole('button', { name: /payment → cards/ }).click()
  await expect(details.getByText('118% load')).toBeVisible()
  await details.getByRole('slider', { name: 'Capacity' }).fill('38')
  await expect(details.getByText('59% load')).toBeVisible()
  expect(errors).toEqual([])
})

test('service map names its services and connections for screen readers', async ({
  page
}) => {
  await page.goto('/react/service-map/')
  const list = page.getByRole('listbox', { name: 'Services and connections' })
  await expect(
    list.getByRole('option', { name: /^cards\.example, Failing, / })
  ).toHaveCount(1)
  await expect(
    list.getByRole('option', { name: 'payment → cards.example' })
  ).toHaveCount(1)
  await expect(list.getByRole('option', { name: /service:/ })).toHaveCount(0)
})

test('service map opens its menu, replays a trace and reports a bad file', async ({
  page
}) => {
  const errors = watchErrors(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/react/service-map/')
  await page
    .locator('.map')
    .click({ button: 'right', position: { x: 12, y: 12 } })
  await page.getByRole('menuitem', { name: 'Show load' }).click()
  await expect(page.getByRole('slider', { name: 'Traffic' })).toBeVisible()

  await page.getByRole('button', { name: /payment → cards/ }).click()
  await page.getByRole('button', { name: 'Play on map' }).click()
  const playback = page.getByRole('group', { name: 'Trace playback' })
  await expect(playback).toContainText('1 of 11')
  await playback.getByRole('button', { name: 'Next call' }).click()
  await expect(playback).toContainText('2 of 11')
  await playback.getByRole('button', { name: 'Close playback' }).click()

  await page.locator('input[type="file"]').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('not json')
  })
  await expect(page.getByRole('alert')).toContainText('Could not open bad.json')
  expect(errors).toEqual([])
})

test('service map follows the site appearance and fits a phone', async ({
  page
}) => {
  const errors = watchErrors(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/react/service-map/')
  await expect(page.locator('.map canvas').first()).toBeVisible()
  await firstPaint(page)
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(16, 25, 50)')
  await page.getByLabel('Appearance').selectOption('dark')
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(241, 245, 251)')
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
  expect(errors).toEqual([])
})

test('time windows keep their labels and bars inside at every width', async ({
  page
}) => {
  await page.goto('/react/service-map/')
  await expect(page.locator('.window')).toHaveCount(6)
  for (const width of [320, 390, 600, 768, 960, 961, 1100, 1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const outside = await page.locator('.window').evaluateAll((windows) =>
      windows.flatMap((window) => {
        const right = window.getBoundingClientRect().right
        return [...window.querySelectorAll('span')]
          .filter((item) => {
            const range = document.createRange()
            range.selectNodeContents(item)
            return (
              Math.max(
                item.getBoundingClientRect().right,
                range.getBoundingClientRect().right
              ) >
              right + 0.5
            )
          })
          .map((item) => item.textContent || item.className)
      })
    )
    expect(outside, `at ${width}px`).toEqual([])
  }
})

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true }
// The ninth row on the left is payment.
const payment = { x: 140, y: 8 + 8.4 * 48 }

test('a phone shows the map at a readable size', async ({ browser }) => {
  const context = await browser.newContext(phone)
  const page = await context.newPage()
  await page.goto('/react/service-map/')
  const box = (await page.locator('.map').boundingBox())!
  // 13 rows of 48 pixels. A smaller map would shrink the names again.
  expect(box.height).toBe(13 * 48 + 16)
  await firstPaint(page)
  await page.touchscreen.tap(box.x + payment.x, box.y + payment.y)
  await expect(
    page
      .getByRole('complementary', { name: 'Details' })
      .getByRole('heading', { level: 2 })
  ).toHaveText('payment')
  await context.close()
})

test('on a phone a swipe scrolls the page and a long press opens the menu', async ({
  browser,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'Real touches need a CDP session.')
  const context = await browser.newContext(phone)
  const page = await context.newPage()
  await page.goto('/react/service-map/')
  await firstPaint(page)
  const session = await context.newCDPSession(page)
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    ...touchPoints: { x: number; y: number }[]
  ) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  const menu = page.getByRole('menu', { name: 'payment' })

  await touch('touchStart', { x: 200, y: 750 })
  for (let y = 735; y >= 450; y -= 15) await touch('touchMove', { x: 200, y })
  await touch('touchEnd')
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100)
  await expect(page.getByRole('menu')).toHaveCount(0)

  const box = (await page.locator('.map').boundingBox())!
  await touch('touchStart', { x: box.x + payment.x, y: box.y + payment.y })
  await expect(menu).toBeVisible()
  await touch('touchEnd')
  await expect(menu).toBeVisible()
  await context.close()
})
