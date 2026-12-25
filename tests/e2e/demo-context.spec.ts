import { expect, test } from '@playwright/test'
import { settledPixels } from './support/canvas.js'

for (const path of [
  'vanilla/basic',
  'vanilla/csv-import',
  'react/explorer',
  'vanilla/documentation-references'
]) {
  test(`${path} discloses context without increasing closed startup height`, async ({
    page
  }) => {
    await page.goto(`/${path}/`)
    const canvas = page.locator('canvas').first()
    await expect(canvas).toBeVisible()
    const details = page.locator('.example-context')
    const summary = details.locator('summary')
    await expect(details).not.toHaveAttribute('open')
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      // The canvas follows a new width a moment later.
      await settledPixels(canvas)
      const bounds = await canvas.boundingBox()
      expect(bounds!.y).toBeLessThan(650)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      // Phones keep the links and this panel in the menu.
      const menu = page.locator('.example-menu-toggle')
      if (await menu.isVisible()) await menu.click()
      const before = await canvas.boundingBox()
      await details.evaluate((element) => {
        element.hidden = true
      })
      expect((await canvas.boundingBox())!.y).toBe(before!.y)
      await details.evaluate((element) => {
        element.hidden = false
      })
      await summary.focus()
      await summary.press('Enter')
      await expect(details).toHaveAttribute('open', '')
      await expect(details.getByText(/Startup context/)).toBeVisible()
      expect(await canvas.boundingBox()).toEqual(before)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      await summary.press('Tab')
      await expect(details.getByRole('link').first()).toBeFocused()
      await summary.focus()
      await summary.press('Space')
      await expect(details).not.toHaveAttribute('open')
      await expect(summary).toBeFocused()
      if (await menu.isVisible()) {
        await page.keyboard.press('Escape')
        await expect(summary).toBeHidden()
      }
    }
  })
}

test('the closed navigation holds its place with wider system-font metrics', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/vanilla/basic/')
  await page.addStyleTag({
    content: '.example-introduction { font-family: monospace; }'
  })
  const canvas = page.locator('canvas').first()
  await expect(canvas).toBeVisible()
  const details = page.locator('.example-context')
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const graphTop = (await canvas.boundingBox())!.y
    await details.evaluate((element) => {
      element.hidden = true
    })
    expect((await canvas.boundingBox())!.y).toBe(graphTop)
    await details.evaluate((element) => {
      element.hidden = false
    })
  }
})

for (const dataset of ['commerce', 'workspace']) {
  test(`open context retains ${dataset} graph state and correct real Canvas picking`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    // Without the selection fade, every picture below is final at once.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`/react/explorer/?dataset=${dataset}`)
    const canvas = page.locator('canvas')
    await expect(canvas).toBeVisible()
    await page.getByLabel('Layout', { exact: true }).selectOption('grid')
    const query = dataset === 'commerce' ? 'orders' : '@graphspotlight/react'
    const title = dataset === 'commerce' ? 'Orders' : '@graphspotlight/react'
    await page.getByLabel('Find a component', { exact: true }).fill(query)
    await page
      .locator('.component-list')
      .getByRole('button', {
        name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)
      })
      .click()
    await expect(
      page.getByRole('heading', { name: title, exact: true })
    ).toBeVisible()
    await page
      .getByRole('button', { name: 'Clear selection', exact: true })
      .click()
    const original = await canvas.elementHandle()
    const pixels = await settledPixels(canvas)
    const zoom = await page.getByLabel('Zoom level').textContent()
    const table = await page
      .getByRole('table', { name: 'Source graph items' })
      .textContent()
    const summary = page.locator('.example-context summary')
    await summary.focus()
    await summary.press('Enter')
    await expect(page.locator('.example-context')).toHaveAttribute('open', '')
    expect(
      await canvas.evaluate((element, old) => element === old, original)
    ).toBe(true)
    expect(await settledPixels(canvas)).toBe(pixels)
    // The public result action centers the known node. Selection clearing does
    // not move camera. Opening the disclosure changes only the DOM offset.
    await canvas.scrollIntoViewIfNeeded()
    const box = (await canvas.boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    await expect(
      page.getByRole('heading', { name: title, exact: true })
    ).toBeVisible()
    await summary.focus()
    await summary.press('Enter')
    await expect(summary).toBeFocused()
    await expect(
      page.getByLabel('Find a component', { exact: true })
    ).toHaveValue(query)
    await expect(page.getByLabel('Layout', { exact: true })).toHaveValue('grid')
    await expect(page.getByLabel('Zoom level')).toHaveText(zoom!)
    expect(
      await page
        .getByRole('table', { name: 'Source graph items' })
        .textContent()
    ).toBe(table)
    await expect(
      page.getByRole('heading', { name: title, exact: true })
    ).toBeVisible()
    expect(
      await canvas.evaluate((element, old) => element === old, original)
    ).toBe(true)
    await expect(canvas).toHaveCount(1)
  })
}

test('a preview with an unavailable source fits on a narrow screen', async ({
  page
}) => {
  await page.goto('/vanilla/integration-inspector/')
  const nav = page.getByRole('navigation', { name: 'Example documentation' })
  const source = nav.getByRole('link', { name: 'View source' })
  // A public projection may replace the private source link with plain text.
  if (await source.count()) {
    await source.evaluate((link) => {
      const notice = document.createElement('span')
      notice.textContent = 'Source is not available in this preview.'
      link.replaceWith(notice)
    })
  }
  const notice = nav.getByText('Source is not available in this preview.')
  const disclosure = nav.locator('.example-context')
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    if (!(await nav.isVisible()))
      await page.getByRole('button', { name: 'Menu' }).click()
    await expect(notice).toBeVisible()
    for (const open of [false, true]) {
      await disclosure.evaluate((element, value) => {
        element.toggleAttribute('open', value)
      }, open)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      const bounds = await notice.boundingBox()
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
    }
  }
})
