import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('turns the names of circles and trees outward', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--names-outside&viewMode=story'
  )
  const canvas = page
    .getByLabel('Members of the orchestra', { exact: true })
    .locator('canvas')
    .first()
  const toggle = page.getByLabel('Names outside')
  for (const layout of ['Circle', 'Rings', 'Dendrogram', 'Row']) {
    await page.getByRole('combobox', { name: 'Layout' }).selectOption(layout)
    await toggle.check()
    const outside = await pictureSettled(canvas)
    await toggle.uncheck()
    expect(await pictureSettled(canvas)).not.toBe(outside)
  }
  expect(errors).toEqual([])
})
