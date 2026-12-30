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
  const marked = await pictureSettled(canvas)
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

test('names pins that contradict the direction of the lines', async ({
  page
}) => {
  await open(page, 'pins')
  const graph = page.getByLabel('From ingredients to products', { exact: true })
  const conflicts = page.getByLabel('Contradictions', { exact: true })
  await expect(conflicts).toHaveText('')
  // "Eggs" lead to the pinned "Sponge". Move them to the other side of it.
  const nodes = graph.getByRole('listbox', { name: 'Nodes and edges' })
  await nodes.focus()
  const active = () =>
    nodes.evaluate(
      (list) =>
        list.ownerDocument.getElementById(
          list.getAttribute('aria-activedescendant') ?? ''
        )?.textContent ?? ''
    )
  for (let step = 0; step < 9; step++) await page.keyboard.press('ArrowDown')
  expect(await active()).toMatch(/^Eggs/)
  for (let step = 0; step < 40; step++)
    await page.keyboard.press('Shift+ArrowRight')
  const message =
    '"Sponge" is not pinned after "Eggs", although edges lead there.'
  await page.getByRole('button', { name: 'Arrange again' }).click()
  await expect(conflicts).toHaveText(message)
  await page.getByRole('button', { name: 'Unpin all' }).click()
  await expect(conflicts).toHaveText('')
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

  // Room for a box that opens is no reason to pin a node.
  await press('Open or close the market')
  await page.getByLabel('Make room for the open market').uncheck()
  await press('Open or close the market')
  await expect(pinned).toHaveText('Gate, Church, Bridge')

  await page.getByLabel('Pin what people move').uncheck()
  await press('Unpin all')
  await press('Move the bridge up')
  await expect(pinned).toHaveText('Nothing')
})
