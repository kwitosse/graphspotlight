import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const path = '/react/fraud-investigation/'

function parts(page: Page) {
  const details = page.getByRole('region', { name: 'Details' })
  return {
    graph: page.getByRole('group', { name: /^Case graph with/ }),
    details,
    heading: details.getByRole('heading', { level: 2 }),
    from: page.getByRole('slider', { name: 'From', exact: true }),
    time: page.getByRole('slider', { name: 'To', exact: true })
  }
}

test('walks through the whole case', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  const { heading, time } = parts(page)
  const tour = page.getByRole('region', { name: 'Walkthrough' })
  const next = tour.getByRole('button', { name: 'Next' })
  await page.getByRole('button', { name: 'Walk me through' }).click()
  await expect(tour).toContainText('1 of 6')
  await expect(heading).toHaveText('Account 4471')
  await next.click()
  await expect(heading).toHaveText('Where the money went')
  await expect(page.getByRole('radio', { name: 'Money flow' })).toBeChecked()
  await next.click()
  await expect(heading).toHaveText('Device A')
  await next.click()
  await expect
    .poll(async () => Number(await time.inputValue()))
    .toBeLessThan(0.9)
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await next.click()
  await expect(heading).toHaveText('Group 1')
  await expect(time).toHaveAttribute('aria-valuetext', /16 Nov/)
  await next.click()
  await expect(heading).toHaveText('Account 2210')
  await tour.getByRole('button', { name: 'Done' }).click()
  await expect(tour).toBeHidden()
  expect(errors).toEqual([])
})

test('opens neighbors, filters and follows the money', async ({ page }) => {
  await page.goto(path)
  const { graph, details, heading } = parts(page)
  await expect(graph).toHaveAccessibleName(/^Case graph with 16 parties/)
  await details.getByRole('button', { name: 'Device A' }).click()
  await details.getByRole('button', { name: 'Open 2 more' }).click()
  await expect(graph).toHaveAccessibleName(/^Case graph with 18 parties/)
  await expect(
    details.getByRole('button', { name: 'Account 4498' })
  ).toBeVisible()

  await page.getByRole('checkbox', { name: /^Devices/ }).uncheck()
  await expect(graph).toHaveAccessibleName(/^Case graph with 17 parties/)
  await page.getByRole('slider', { name: /^Payments from/ }).press('End')
  await expect(page.getByText('€3,000', { exact: true })).toBeVisible()

  await details.getByRole('button', { name: 'Account 4498' }).click()
  await details.getByRole('button', { name: 'Follow the money' }).click()
  await expect(heading.first()).toHaveText('Where the money went')
  await expect(
    details.getByRole('button', { name: /^Crypto exchange/ })
  ).toBeVisible()
  await details.getByRole('button', { name: 'Overview' }).click()
  await expect(page.getByRole('radio', { name: 'Network' })).toBeChecked()
})

test('shows only the payments of a time range', async ({ page }) => {
  await page.goto(path)
  const { graph, from, time } = parts(page)
  await expect(graph).toHaveAccessibleName(/^Case graph with 16 parties/)
  const picture = () =>
    page
      .locator('.graph canvas')
      .first()
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  // The graph has its name before its first picture is complete.
  let whole = ''
  await expect(async () => {
    const last = whole
    whole = await picture()
    expect(whole).toBe(last)
  }).toPass({ intervals: [200] })
  await expect(from).toHaveAttribute('aria-valuetext', /2 Nov/)
  await from.press('End')
  await expect(from).toHaveAttribute('aria-valuetext', /16 Nov/)
  await expect.poll(picture).not.toBe(whole)
  await from.press('Home')
  await expect(time).toHaveAttribute('aria-valuetext', /16 Nov/)
  await expect.poll(picture).toBe(whole)
})

test('double-click opens a party in the graph', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(path)
  const { graph, details } = parts(page)
  await expect(graph).toHaveAccessibleName(/^Case graph with 16 parties/)
  // Choosing a party in the panel moves it to the middle of the graph.
  await details.getByRole('button', { name: 'Device A' }).click()
  await page.locator('.graph canvas').first().dblclick()
  await expect(graph).toHaveAccessibleName(/^Case graph with 18 parties/)
})

test('collects a group in the case file', async ({ page }) => {
  await page.goto(path)
  const { details, heading } = parts(page)
  await details.getByRole('button', { name: 'Overview' }).click()
  await details.getByRole('button', { name: /^Group 1/ }).click()
  await expect(heading).toHaveText('Group 1')
  await details.getByRole('button', { name: 'Add 9 accounts' }).click()
  await details.getByRole('button', { name: 'Overview' }).click()
  const download = page.waitForEvent('download')
  await details.getByRole('button', { name: 'Download as CSV' }).click()
  const file = await (await download).path()
  expect((await readFile(file, 'utf8')).trim().split('\n')).toHaveLength(10)
})

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(path)
  const { graph, details } = parts(page)
  await expect(graph).toBeVisible()
  await page.getByRole('button', { name: 'Walk me through' }).click()
  await details.getByRole('button', { name: 'Follow the money' }).click()
  await expect(details.getByText('Where the money went')).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})
