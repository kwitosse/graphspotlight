import { readFile } from 'node:fs/promises'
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
const table = (page: Page, name: string) =>
  page.getByRole('grid', { name, exact: true })
const marked = (page: Page, name: string) =>
  table(page, name).getByRole('row', { selected: true }).getByRole('rowheader')

test('shares selection and filters between table and graph', async ({
  page
}) => {
  const errors = await open(page, 'table')
  const graph = page.getByRole('group', { name: 'Suppliers', exact: true })
  const items = graph.getByRole('listbox', { name: 'Nodes and edges' })
  const nodes = table(page, 'Nodes')
  await expect(nodes.getByRole('rowheader')).toHaveCount(12)

  await nodes.getByRole('rowheader', { name: 'Gearhaus' }).click()
  await expect(
    items.getByRole('option', { name: /^Gearhaus/, selected: true })
  ).toBeAttached()
  await items.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(marked(page, 'Nodes')).not.toHaveText('Gearhaus')

  await nodes.getByRole('button', { name: 'Staff' }).click()
  await expect(nodes.getByRole('rowheader').first()).toHaveText('Cork Hands')
  await graph.getByRole('button', { name: /^Filter/ }).click()
  await page.getByRole('checkbox', { name: /^Portugal/ }).uncheck()
  await expect(nodes.getByRole('rowheader').first()).toHaveText('Leather Line')
  await expect(
    page.getByRole('button', { name: 'Nodes 10 of 12' })
  ).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save as CSV' }).click()
  ])
  expect(download.suggestedFilename()).toBe('nodes.csv')
  expect(await readFile((await download.path())!, 'utf8')).toContain(
    'Leather Line,Italy,27,2019-10-08,"saddles, grips"'
  )
  expect(errors).toEqual([])
})

test('works with the keyboard alone and opens closed groups', async ({
  page
}) => {
  const errors = await open(page, 'table')
  const deliveries = table(page, 'Lieferungen')
  await expect(deliveries.getByRole('rowheader').first()).toHaveText(
    'Alu North'
  )
  // The last button before the table, then one stop for all cells.
  await page.getByRole('button', { name: 'Als CSV speichern' }).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await page.keyboard.press('Shift+ArrowDown')
  // Deliveries to and from the closed group share an edge, so more rows light up.
  await expect(marked(page, 'Lieferungen').nth(1)).toHaveText('Tube & Co')
  await page.keyboard.press('Tab')
  await expect(deliveries.locator(':focus')).toHaveCount(0)

  await page.getByRole('button', { name: 'Lieferanten 12' }).press('Enter')
  const suppliers = table(page, 'Lieferanten')
  await suppliers.getByRole('rowheader', { name: 'Tube & Co' }).click()
  await expect(marked(page, 'Lieferanten')).toHaveCount(3)
  await page.keyboard.press('Enter')
  await expect(marked(page, 'Lieferanten')).toHaveText(['Tube & Co'])

  expect(errors).toEqual([])
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'table-without-react')
  const nodes = table(page, 'Nodes')
  await expect(nodes.getByRole('rowheader').first()).toHaveText('Violin')
  await nodes.getByRole('rowheader', { name: 'Horn' }).click()
  await expect(page.getByLabel('Last change')).toHaveText('1 selected')
  await page.getByRole('button', { name: 'Only soloists' }).click()
  await expect(nodes.getByRole('rowheader')).toHaveText([
    'Violin',
    'Cello',
    'Oboe'
  ])
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(
    table(page, 'Instrumente').getByRole('columnheader', { name: 'Instrument' })
  ).toBeVisible()
  expect(errors).toEqual([])
})
