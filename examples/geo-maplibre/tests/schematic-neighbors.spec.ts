import { expect, test, type Page } from '@playwright/test'
import { stubOpenFreeMap } from './openfreemap-stub.js'

const schematicCard = (page: Page) =>
  page.getByRole('button', {
    name: 'Inspect schematic neighbor Unlocated queue'
  })

const anchor = (page: Page) =>
  page
    .locator('.schematic-connector[data-anchor="0"]')
    .evaluate((line: HTMLElement) => ({
      x: Number.parseFloat(line.style.left),
      y: Number.parseFloat(line.style.top)
    }))

const openBerlin = async (page: Page) => {
  await page.locator('#search').fill('Berlin gateway')
  await page.locator('#results button').first().click()
  await page.getByRole('button', { name: 'Focus location' }).click()
}

for (const framework of ['vanilla', 'react'] as const)
  test(`${framework}: schematic selection and anchoring survive map, topology and restore`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await stubOpenFreeMap(page)
    await page.goto(`/${framework}/`)
    await expect(page.locator('#status')).toContainText('Map ready')
    await openBerlin(page)
    const toggle = page.getByRole('checkbox', {
      name: 'Show neighbors without a location'
    })
    await toggle.check()
    const card = schematicCard(page)
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-schematic-node', 'missing')
    await expect(card).toHaveAttribute('data-anchor', '0')
    await expect(
      page.getByRole('button', { name: 'Export map image (PNG)' })
    ).toBeDisabled()
    await expect(page.locator('#export-availability')).toContainText(
      'while schematic neighbors are enabled'
    )

    const original = await anchor(page)
    const box = await card.boundingBox()
    const surface = await page.locator('#scene').boundingBox()
    if (!box || !surface)
      throw new Error('Schematic card or map surface is missing')
    const x = original.x + surface.x
    const y = original.y + surface.y
    const nearestX = Math.max(box.x, Math.min(x, box.x + box.width))
    const nearestY = Math.max(box.y, Math.min(y, box.y + box.height))
    expect(Math.hypot(nearestX - x, nearestY - y)).toBeGreaterThan(25)

    await card.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#selection')).toContainText('["missing"]')
    await expect(page.locator('#location-status')).toContainText(
      'Location unavailable: missing'
    )
    await page.getByRole('button', { name: 'Bookmark', exact: true }).click()
    await expect(page.locator('#restore')).toBeEnabled()

    await page.mouse.move(
      surface.x + surface.width / 2 - 100,
      surface.y + surface.height / 2 + 80
    )
    await page.mouse.down()
    await page.mouse.move(
      surface.x + surface.width / 2 - 150,
      surface.y + surface.height / 2 + 80,
      { steps: 6 }
    )
    await page.mouse.up()
    await expect
      .poll(async () => Math.abs((await anchor(page)).x - original.x))
      .toBeGreaterThan(30)
    await expect(page.locator('#selection')).toContainText('["missing"]')
    await page.getByRole('button', { name: 'Show topology' }).click()
    await expect(card).toBeHidden()
    await expect(toggle).toBeDisabled()
    await expect(page.locator('#selection')).toContainText('["missing"]')

    await page.getByRole('button', { name: 'Restore bookmark' }).click()
    await expect(
      page.getByRole('button', { name: 'Show topology' })
    ).toBeVisible()
    await expect(card).toBeVisible()
    await expect(toggle).toBeChecked()
    await expect
      .poll(async () => Math.abs((await anchor(page)).x - original.x))
      .toBeLessThan(1)
    await expect(page.locator('#selection')).toContainText('["missing"]')
    await toggle.uncheck()
    await expect(card).toBeHidden()
    await expect(
      page.getByRole('button', { name: 'Export map image (PNG)' })
    ).toBeEnabled()
    expect(errors).toEqual([])
  })

test('a narrow camera keeps the logical card within the map and tracks a native zoom', async ({
  page
}) => {
  await stubOpenFreeMap(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/vanilla/')
  await expect(page.locator('#status')).toContainText('Map ready')
  await openBerlin(page)
  await page
    .getByRole('checkbox', { name: 'Show neighbors without a location' })
    .check()
  const card = schematicCard(page)
  await expect(card).toBeVisible()
  const zoom = page.getByRole('button', { name: 'Zoom in' })
  await zoom.click()
  await expect(card).toBeVisible()
  const box = await card.boundingBox()
  const surface = await page.locator('#scene').boundingBox()
  if (!box || !surface)
    throw new Error('Schematic card or map surface is missing')
  expect(box.x).toBeGreaterThanOrEqual(surface.x)
  expect(box.x + box.width).toBeLessThanOrEqual(surface.x + surface.width)
  expect(box.y).toBeGreaterThanOrEqual(surface.y)
  expect(box.y + box.height).toBeLessThanOrEqual(surface.y + surface.height)
})
