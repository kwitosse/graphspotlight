import { test, expect, type Page } from '@playwright/test'
import { stubOpenFreeMap } from './openfreemap-stub.js'

test.beforeEach(({ page }) => stubOpenFreeMap(page))

const groups = (page: Page) =>
  page.locator('#cluster-list button[data-cluster-id]')

async function zoomOutUntilGrouped(page: Page) {
  for (let step = 0; step < 4; step++) {
    if ((await groups(page).count()) > 0) return
    await page.locator('.maplibregl-ctrl-zoom-out').click()
    await page.waitForTimeout(400)
    await expect(page.locator('#status')).toContainText('Map ready')
  }
  await expect(groups(page).first()).toBeVisible()
}

for (const framework of ['vanilla', 'react'])
  test(`${framework}: optional location groups expand by pointer and keyboard without changing source or selection`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`/${framework}/`)
    await expect(page.locator('#status')).toContainText('Map ready')
    await page.locator('#search').fill('Paris API')
    await page.locator('#results button').first().click()
    const selection = await page.locator('#selection').textContent()
    await page.locator('#search').fill('')
    const rows = await page.locator('#results button').count()

    // Off by default: no groups even when zoomed out.
    await page.locator('.maplibregl-ctrl-zoom-out').click()
    await page.waitForTimeout(450)
    await expect(groups(page)).toHaveCount(0)

    await page.locator('#cluster-toggle').check()
    await zoomOutUntilGrouped(page)
    const first = groups(page).first()
    await expect(first).toContainText(/Expand group of \d+:/)
    const label = (await first.textContent())!
    expect(Number(/group of (\d+)/.exec(label)![1])).toBeGreaterThan(1)
    // Grouping is presentation only: the source catalog is complete and selection intact.
    await expect(page.locator('#results button')).toHaveCount(rows)
    await expect(page.locator('#selection')).toHaveText(selection!)

    // Pointer: clicking the drawn group marker fits its members.
    const x = Number(await first.getAttribute('data-x')),
      y = Number(await first.getAttribute('data-y'))
    const box = (await page.locator('.maplibregl-canvas').boundingBox())!
    await page.mouse.click(box.x + x, box.y + y)
    await expect
      .poll(async () => (await groups(page).allTextContents()).join('|'), {
        timeout: 5000
      })
      .not.toBe(label)
    await expect(page.locator('#selection')).toHaveText(selection!)

    // Keyboard: the group list is a complete non-pointer path.
    await zoomOutUntilGrouped(page)
    await expect(page.locator('#status')).toContainText('Map ready')
    const before = (await groups(page).allTextContents()).join('|')
    await groups(page).first().press('Enter')
    await expect
      .poll(async () => (await groups(page).allTextContents()).join('|'))
      .not.toBe(before)

    // Export still captures the current grouped frame.
    await zoomOutUntilGrouped(page)
    const download = page.waitForEvent('download')
    await page.locator('#export-map').click()
    await download
    await expect(page.locator('#export-status')).toContainText('Exported')

    await page.locator('#cluster-toggle').uncheck()
    await expect(groups(page)).toHaveCount(0)
    await expect(page.locator('#results button')).toHaveCount(rows)
    expect(errors).toEqual([])
  })
