import { expect, test, type Page } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

const open = async (page: Page, story: string) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
}

test('pins what a person drags and keeps it through a new layout', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await open(page, 'pins')
  const pinned = page.getByLabel('Pinned', { exact: true })
  await expect(pinned).toHaveText('Sponge')
  const graph = page.getByLabel('From ingredients to products', { exact: true })
  const canvas = graph.locator('canvas').first()
  const image = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())

  // The marker is drawn on the node.
  const marked = await image()
  await page.getByLabel('Show the pins').uncheck()
  await expect.poll(image).not.toBe(marked)
  await page.getByLabel('Show the pins').check()
  await expect.poll(image).toBe(marked)

  // Moving with the keyboard counts like a drag.
  const nodes = graph.getByRole('listbox', { name: 'Nodes and edges' })
  await nodes.focus()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(pinned).toHaveText(/^Sponge, Flour$/)
  await page.getByRole('button', { name: 'Arrange again' }).click()
  await expect(pinned).toHaveText('Sponge, Flour')

  const add = page.getByRole('button', { name: 'Add a product' })
  for (let count = 0; count < 6; count++) await add.click()
  await expect(add).toBeDisabled()
  await expect(
    nodes.getByRole('option').filter({ hasText: 'Strudel' })
  ).not.toHaveCount(0)

  await page.getByRole('button', { name: 'Unpin all' }).click()
  await expect(pinned).toHaveText('Nothing is pinned.')
  expect(errors).toEqual([])
})

test('makes room in a full grid, or leaves everything in place', async ({
  page
}) => {
  await open(page, 'pins')
  const canvas = page
    .getByLabel('Allotment', { exact: true })
    .locator('canvas')
    .first()
  const image = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  const start = await pictureSettled(canvas)
  const build = page.getByRole('button', { name: 'Build something' })
  await build.click()
  await expect.poll(image).not.toBe(start)
  const moved = await image()

  await page.getByRole('button', { name: 'Start again' }).click()
  await expect.poll(image).toBe(start)
  await page.getByLabel('Move the beds aside').uncheck()
  await build.click()
  await expect.poll(image).not.toBe(start)
  expect(await image()).not.toBe(moved)
})

test('marks a pinned card with its own content', async ({ page }) => {
  await open(page, 'pins')
  await expect(page.getByText('📌 Oven')).toBeVisible()
  await expect(page.getByText('📌 Shelf')).toHaveCount(0)
})

test('pins, saves and restores without React', async ({ page }) => {
  await open(page, 'pins-without-react')
  const pinned = page.getByLabel('Pinned', { exact: true })
  const press = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  await expect(pinned).toHaveText('Gate')
  await press('Pin or unpin the church')
  await expect(pinned).toHaveText('Gate, Church')
  await press('Move the bridge up')
  await expect(pinned).toHaveText('Gate, Church, Bridge')
  await press('Save the view')
  await press('Unpin all')
  await expect(pinned).toHaveText('Nothing')
  await press('Restore it')
  await expect(pinned).toHaveText('Gate, Church, Bridge')
  await press('Add a café')
  await press('Arrange again')
  await expect(pinned).toHaveText('Gate, Church, Bridge')

  await page.getByLabel('Pin what people move').uncheck()
  await press('Unpin all')
  await press('Move the bridge up')
  await expect(pinned).toHaveText('Nothing')
})
