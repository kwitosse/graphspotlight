import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}
/** Each group in view has one button. */
const boxes = (page: Page, graph: string) =>
  page
    .getByRole('group', { name: graph, exact: true })
    .getByRole('button')
    .filter({ hasText: /^(−|\+\d+)$/ })

test('groups by two fields, by selection and takes it back', async ({
  page
}) => {
  const errors = await open(page, 'group-picker')
  const graph = page.getByRole('group', { name: 'Company', exact: true })
  const field = graph.getByRole('combobox', { name: 'Group by' })
  const inner = graph.getByRole('combobox', { name: 'Then by' })
  const list = graph.getByRole('listbox', { name: 'Nodes and edges' })
  const groups = boxes(page, 'Company')
  await expect(list.getByRole('option').first()).toBeAttached()
  await expect(groups).toHaveCount(0)
  await expect(inner).toHaveCount(0)

  await field.selectOption('Team')
  await expect(groups).toHaveCount(4)
  await inner.selectOption('City')
  await expect(groups).toHaveCount(13)
  await graph.getByRole('button', { name: 'Close all' }).press('Enter')
  await expect(groups).toHaveCount(4)
  await graph.getByRole('button', { name: 'Open all' }).press('Enter')
  await expect(groups).toHaveCount(13)
  await field.selectOption('')
  await expect(groups).toHaveCount(0)
  // Changes in quick succession are one step of the history.
  await page.waitForTimeout(1_000)

  await list.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  // The nodes and the camera still move, and that closes an open menu.
  const group = page.getByRole('menuitem', { name: 'Group 2 selected' })
  const name = graph.getByRole('textbox', { name: 'Group name' })
  await expect(async () => {
    // In a slow browser, the field appears after the first attempt has ended.
    if (!(await name.isVisible())) {
      await page.keyboard.press('Shift+F10')
      await group.press('Enter', { timeout: 500 })
    }
    await expect(name).toBeFocused({ timeout: 500 })
  }).toPass()
  await name.fill('Friends')
  await name.press('Enter')
  await expect(list).toBeFocused()
  await expect(groups).toHaveAccessibleName(/Friends/)
  await page.keyboard.press('<')
  await expect(groups).toHaveCount(0)
  await page.keyboard.press('>')
  await expect(groups).toHaveCount(1)
  await graph.getByRole('button', { name: 'Ungroup' }).click()
  await expect(groups).toHaveCount(0)
  expect(errors).toEqual([])
})

test('remembers a translated choice', async ({ page }) => {
  const errors = await open(page, 'group-picker')
  const picker = page.getByRole('group', { name: 'Gruppen' })
  const field = picker.getByRole('combobox', { name: 'Gruppieren' })
  await expect(boxes(page, 'Firma')).toHaveCount(3)
  await field.selectOption('team')
  await expect(boxes(page, 'Firma')).toHaveCount(4)
  await page.reload()
  await expect(field).toHaveValue('team')
  await expect(boxes(page, 'Firma')).toHaveCount(4)
  expect(errors).toEqual([])
})

test('works without React and in a saved view', async ({ page }) => {
  const errors = await open(page, 'group-picker-without-react')
  const change = page.getByLabel('Last change')
  const groups = boxes(page, 'Garden')
  const field = page.getByRole('combobox', { name: 'Group by' })
  await field.selectOption('Bed')
  await expect(change).toHaveText('Bed')
  await expect(groups).toHaveCount(3)
  await page.getByRole('button', { name: 'What a pizza needs' }).click()
  await page.getByRole('button', { name: 'Save the view' }).click()
  const saved = await groups.count()
  expect(saved).toBeGreaterThan(3)
  await field.selectOption('')
  await page.getByRole('button', { name: 'What a pizza needs' }).click()
  await expect(groups).toHaveCount(0)
  await page.getByRole('button', { name: 'Back to the saved view' }).click()
  await expect(groups).toHaveCount(saved)
  await expect(field).toHaveValue('Bed')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(page.getByText('None', { exact: true })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = await open(page, 'group-picker')
  const graph = page.getByRole('group', { name: 'Company', exact: true })
  const field = graph.getByRole('combobox', { name: 'Group by' })
  // Nothing lies on top of a control, or the press would fail.
  await graph.getByPlaceholder('Search').click({ trial: true })
  await field.click({ trial: true })
  await field.selectOption('Team')
  await graph.getByRole('button', { name: 'Back' }).click({ trial: true })
  await graph.getByRole('button', { name: 'Close all' }).click()
  await expect(graph.getByText('4 groups, all closed')).toBeAttached()
  await expect(boxes(page, 'Company')).toHaveCount(4)
  expect(errors).toEqual([])
})
