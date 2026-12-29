import AxeBuilder from '@axe-core/playwright'
import { devices, expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story = 'toolbar') => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}
const helpers = (page: Page) =>
  page.getByRole('group', { name: 'Helpers at a street party' })
const toolbar = (page: Page) => helpers(page).getByRole('toolbar')
const selectTwo = async (page: Page) => {
  await helpers(page).getByRole('listbox').focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect(toolbar(page)).toHaveAttribute('aria-label', 'Actions for Amal')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(toolbar(page)).toHaveAttribute(
    'aria-label',
    'Actions for 2 items'
  )
}
const last = (page: Page) => page.getByLabel('Last change')

test('acts on several nodes by keyboard', async ({ page }) => {
  const errors = await open(page)
  await selectTwo(page)
  // The own text comes before the buttons.
  await expect(toolbar(page)).toHaveText(/^2 selected/)
  await page.keyboard.press('Alt+F10')
  const shift = toolbar(page).getByRole('button', { name: 'Shift' })
  await expect(shift).toBeFocused()
  const { violations } = await new AxeBuilder({ page })
    .include('[role="toolbar"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map(({ id }) => id)).toEqual([])

  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(last(page)).toHaveText('Amal, Bo: Evening')
  await expect(shift).toBeFocused()
  await page.keyboard.press('ArrowRight')
  const lead = toolbar(page).getByRole('button', { name: 'Team lead' })
  await expect(lead).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(lead).toHaveAttribute('aria-pressed', 'true')
  // One star, now filled, and the arrow of a menu, which stays hidden.
  await expect(lead.locator('svg')).toHaveCount(2)
  await expect(lead.locator('svg').first()).toHaveAttribute(
    'fill',
    'currentColor'
  )
  await page.keyboard.press('Escape')
  await expect(helpers(page).getByRole('listbox')).toBeFocused()
  // Back in the graph, the shortcuts still work.
  await page.keyboard.press('l')
  await expect(lead).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Delete')
  await expect(last(page)).toHaveText('Removed Amal, Bo')
  await expect(toolbar(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('tells the names of icons and follows the camera', async ({ page }) => {
  const errors = await open(page)
  await selectTwo(page)
  const connect = toolbar(page).getByRole('button', { name: 'Connect' })
  await connect.hover()
  await expect(toolbar(page).getByText('They already work')).toBeVisible()
  const before = (await toolbar(page).boundingBox())!
  const graph = (await helpers(page).boundingBox())!
  await page.mouse.move(graph.x + graph.width - 60, graph.y + 60)
  await expect(toolbar(page).getByText('They already work')).toBeHidden()
  await page.mouse.down()
  await page.mouse.move(graph.x + graph.width - 20, graph.y + 100, { steps: 4 })
  await page.mouse.up()
  await expect
    .poll(async () => Math.round((await toolbar(page).boundingBox())!.x))
    .toBeGreaterThan(Math.round(before.x) + 20)
  expect(errors).toEqual([])
})

test('belongs to items that nobody has selected', async ({ page }) => {
  await open(page)
  const own = page.getByRole('toolbar', { name: 'Aktionen für 3 Elemente' })
  await own.getByRole('button', { name: 'Geprüft' }).click()
  await expect(own).toHaveCount(0)
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'toolbar-without-react')
  const tram = page.getByRole('group', { name: 'Tram stops' })
  await expect(tram.locator('canvas').first()).toBeVisible()
  // Shift and a drag select every stop.
  const box = (await tram.boundingBox())!
  await expect(async () => {
    await page.keyboard.down('Shift')
    await page.mouse.move(box.x + 5, box.y + 5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 5, box.y + box.height - 5, {
      steps: 5
    })
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await expect(
      tram.getByRole('toolbar', { name: 'Actions for 5 stops' })
    ).toBeVisible({ timeout: 500 })
  }).toPass()
  await page.getByRole('button', { name: 'Show it below' }).click()
  await tram.getByRole('button', { name: 'Hide' }).click()
  await expect(page.getByLabel('Tram state')).toContainText('Hidden: Harbor')
  await expect(tram.getByRole('toolbar')).toHaveCount(0)
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  // Another browser cannot start in the middle of a file.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { defaultBrowserType, ...phone } = devices['Pixel 7']
  test.use({ ...phone, viewport: { width: 320, height: 640 } })
  test('stays inside the graph with buttons for fingers', async ({ page }) => {
    const errors = await open(page)
    await selectTwo(page)
    const box = (await toolbar(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    const lead = toolbar(page).getByRole('button', { name: 'Team lead' })
    expect((await lead.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await lead.tap()
    await expect(last(page)).toHaveText('Amal, Bo: true')
    expect(errors).toEqual([])
  })
})
