import { expect, test } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=utc-time-lanes--explore-dependencies&viewMode=story'

test('utc-time-lanes preserves time, stable IDs and visible dependencies while filtering and scrolling', async ({
  page
}) => {
  await page.setViewportSize({ width: 880, height: 800 })
  await page.goto(story)
  const scroll = page.getByRole('region', { name: 'Scrollable UTC timeline' })
  const window = page.getByRole('combobox', { name: 'UTC window' })
  const events = page.getByRole('list', { name: 'Visible events' })
  const check = events.locator('[data-event-id="check"]')
  const index = events.locator('[data-event-id="index"]')
  const publish = events.locator('[data-event-id="publish"]')
  const checkIndex = page.locator('[data-dependency-id="check-index"]')
  const conflict = page.locator('[data-dependency-id="publish-rollback"]')
  await expect(page.getByRole('status')).toHaveText(
    '7 events, 6 dependencies · 36 world units per UTC hour.'
  )
  await expect(check).toHaveAttribute('data-world-x', '216')
  await expect(index).toHaveAttribute('data-world-x', '216')
  expect(await check.getAttribute('data-world-y')).not.toEqual(
    await index.getAttribute('data-world-y')
  )
  await expect(publish).toHaveAttribute('data-world-x', '1512')
  await expect(page.locator('[data-diagnostic-id="signoff"]')).toContainText(
    'missing timestamp'
  )
  await expect(
    page.locator('[data-diagnostic-id="intake-note"]')
  ).toContainText('ending in Z')
  await expect(
    page.locator('[data-diagnostic-id="publish-rollback"]')
  ).toContainText('backward in UTC')
  await expect(
    page.locator('[data-dependency-id="signoff-publish"]')
  ).toHaveCount(0)

  // Coordinates are local to the fixed canvas. This picks the straight
  // dependency between the two simultaneous events.
  const y =
    (Number(await check.getAttribute('data-world-y')) +
      Number(await index.getAttribute('data-world-y'))) /
    2
  await page.locator('.utc-time-chart').click({ position: { x: 64 + 216, y } })
  await expect(checkIndex).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Later 6 hours' }).click()
  const scrollBeforeFilter = await scroll.evaluate((node) => node.scrollLeft)
  expect(scrollBeforeFilter).toBe(216)

  await window.selectOption({ label: '14 April' })
  await expect(page.getByRole('status')).toHaveText(
    '5 events, 4 dependencies · 36 world units per UTC hour.'
  )
  await expect(check).toHaveAttribute('data-world-x', '216')
  await expect(checkIndex).toHaveAttribute('aria-pressed', 'true')
  await expect(publish).toHaveCount(0)
  expect(await scroll.evaluate((node) => node.scrollLeft)).toBe(
    scrollBeforeFilter
  )
  await window.selectOption({ label: '15 April' })
  await expect(check).toHaveCount(0)
  await expect(checkIndex).toHaveCount(0)
  await expect(publish).toHaveAttribute('data-world-x', '1512')
  await conflict.focus()
  await page.keyboard.press('Enter')
  await expect(conflict).toHaveAttribute('aria-pressed', 'true')

  await window.selectOption({ label: 'Both days' })
  await expect(checkIndex).toHaveAttribute('aria-pressed', 'false')
  await expect(conflict).toHaveAttribute('aria-pressed', 'true')
  await expect(check).toHaveAttribute('data-world-x', '216')

  const beforeArrow = await scroll.evaluate((node) => node.scrollLeft)
  await scroll.focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() => scroll.evaluate((node) => node.scrollLeft))
    .toBeGreaterThan(beforeArrow)
})

test('utc-time-lanes distinguishes overlapping Check dependencies by their original IDs', async ({
  page
}) => {
  await page.goto(story)
  const events = page.getByRole('list', { name: 'Visible events' })
  const first = events.locator('[data-event-id="check"]')
  const retry = events.locator('[data-event-id="check-retry"]')
  await expect(first).toContainText('06:00:00.000Z')
  await expect(retry).toContainText('06:01:00.000Z')
  expect(
    Number(await retry.getAttribute('data-world-x')) -
      Number(await first.getAttribute('data-world-x'))
  ).toBeCloseTo(0.6)
  expect(await retry.getAttribute('data-world-y')).toBe(
    await first.getAttribute('data-world-y')
  )

  const list = page.getByRole('list', { name: 'Visible dependencies' })
  for (const id of ['check-assemble', 'retry-assemble']) {
    const name = `Check → Assemble · ID ${id}`
    const button = list.getByRole('button', { name, exact: true })
    await expect(button).toHaveText(name)
    await expect(button).toHaveAttribute('data-dependency-id', id)
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(list.getByRole('button', { pressed: true })).toHaveText(name)
  }
  const unique = list.getByRole('button', {
    name: 'Check → Index',
    exact: true
  })
  await expect(unique).toHaveText('Check → Index')
})

test.describe('touch viewport', () => {
  test.use({
    viewport: { width: 375, height: 780 },
    // Firefox has no mobile mode.
    isMobile: ({ browserName }, use) => use(browserName !== 'firefox'),
    hasTouch: true
  })

  test('utc-time-lanes keeps horizontal navigation inside the plot', async ({
    page
  }) => {
    await page.goto(story)
    const scroll = page.getByRole('region', { name: 'Scrollable UTC timeline' })
    await expect(scroll).toBeVisible()
    await page.getByRole('button', { name: 'Later 6 hours' }).tap()
    await expect
      .poll(() => scroll.evaluate((node) => node.scrollLeft))
      .toBe(216)
    await page.getByRole('button', { name: 'Earlier 6 hours' }).tap()
    await expect.poll(() => scroll.evaluate((node) => node.scrollLeft)).toBe(0)
    const viewport = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth
    }))
    expect(viewport).toEqual({ width: 375, scrollWidth: 375 })
  })
})
