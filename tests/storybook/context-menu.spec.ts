import AxeBuilder from '@axe-core/playwright'
import { devices, expect, test, type Page } from '@playwright/test'

const open = async (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--context-menu&viewMode=story'
  )
  await cameraRests(page)
  return errors
}
/** The nodes are there, and the picture stays the same for a moment. */
const cameraRests = async (page: Page) => {
  const canvas = page
    .getByRole('group', { name: 'Tasks of a move' })
    .locator('canvas')
    .first()
  const picture = () =>
    canvas.evaluate((element: HTMLCanvasElement) => {
      const { width, height } = element
      const pixels = element
        .getContext('2d')!
        .getImageData(0, 0, width, height).data
      const isEmpty = new Set(new Uint32Array(pixels.buffer)).size < 3
      return isEmpty ? '' : element.toDataURL()
    })
  let before = ''
  await expect(async () => {
    const now = await picture()
    const rests = now !== '' && now === before
    before = now
    expect(rests).toBe(true)
  }).toPass({ intervals: [400] })
}
const listOf = (page: Page) =>
  page
    .getByRole('group', { name: 'Tasks of a move' })
    .getByRole('listbox', { name: 'Nodes and edges' })
const entry = (page: Page, name: string) =>
  page.getByRole('menuitem', { name, exact: true })
const choice = (page: Page, name: string) =>
  page.getByRole('menuitemcheckbox', { name, exact: true })
/** The first layout moves the camera, which closes the menu. */
const openMenu = (page: Page) =>
  expect(async () => {
    await listOf(page).focus()
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+F10')
    await page.waitForTimeout(300)
    await expect(page.getByRole('dialog')).toBeFocused({ timeout: 100 })
  }).toPass()

test('uses submenus, check marks and own content by keyboard', async ({
  page
}) => {
  const errors = await open(page)
  const last = page.getByLabel('Last action')
  await openMenu(page)
  const { violations } = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map(({ id }) => id)).toEqual([])

  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Green' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(last).toHaveText('Sort things: #15803d')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await openMenu(page)
  await page.keyboard.press('ArrowDown')
  await expect(entry(page, 'State')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(choice(page, 'Open')).toBeFocused()
  await expect(choice(page, 'Open')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('d')
  await page.keyboard.press('Enter')
  await expect(last).toHaveText('Sort things: Doing')
  expect(errors).toEqual([])
})

test('loads a submenu under the mouse', async ({ page }) => {
  const errors = await open(page)
  await openMenu(page)
  await expect(
    entry(page, 'Copy name').locator('svg[stroke="currentColor"]')
  ).toBeVisible()
  await entry(page, 'Assign to').hover()
  await expect(entry(page, 'Loading…')).toBeVisible()
  await choice(page, 'Ben').click()
  await expect(page.getByLabel('Last action')).toHaveText('Sort things: Ben')
  await expect(page.getByRole('menu')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('runs shortcuts while the graph has the focus', async ({ page }) => {
  const errors = await open(page)
  const last = page.getByLabel('Last action')
  await openMenu(page)
  await page.keyboard.press('Escape')
  await expect(listOf(page)).toBeFocused()
  await page.keyboard.press('s')
  await expect(last).toHaveText('Sort things: true')
  await page.keyboard.press('Delete')
  await expect(last).toHaveText('Deleted Sort things')
  await expect(
    listOf(page).getByRole('option', { name: /Sort things/ })
  ).toHaveCount(0)
  expect(errors).toEqual([])
})

test('opens from a button for the selected node', async ({ page }) => {
  await open(page)
  await openMenu(page)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  const button = page.getByRole('button', { name: 'Actions' })
  await button.click()
  await expect(entry(page, 'Delete')).toBeVisible()
  await button.click()
  await expect(entry(page, 'Delete')).toHaveCount(0)
})

test.describe('on a phone', () => {
  // Another browser cannot start in the middle of a file.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { defaultBrowserType, ...phone } = devices['Pixel 7']
  // Too narrow for two menus side by side.
  test.use({ ...phone, viewport: { width: 320, height: 640 } })
  test('covers the menu with the submenu and leads back', async ({ page }) => {
    const errors = await open(page)
    await openMenu(page)
    await entry(page, 'State').tap()
    const back = entry(page, 'Back')
    await expect(back).toBeVisible()
    const size = page.viewportSize()!
    const box = (await page.getByRole('menu', { name: 'State' }).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(size.width)
    await back.tap()
    await expect(back).toHaveCount(0)
    await expect(entry(page, 'State')).toBeFocused()
    await entry(page, 'State').tap()
    await choice(page, 'Done').tap()
    await expect(page.getByLabel('Last action')).toHaveText('Sort things: Done')
    expect(errors).toEqual([])
  })
})
