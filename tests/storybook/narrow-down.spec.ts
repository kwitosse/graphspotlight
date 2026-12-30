import { devices, expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}
/** Nodes and edges that a graph shows, or only those with a text. */
const itemsOf = (page: Page, graph: string, text = '') =>
  page
    .getByRole('group', { name: graph, exact: true })
    .getByRole('listbox', { name: 'Nodes and edges' })
    .getByRole('option')
    .filter({ hasText: text })

/** The first layout moves the camera, and that closes an open menu. */
async function firstPicture(page: Page, graph: string) {
  const canvas = page
    .getByRole('group', { name: graph, exact: true })
    .locator('canvas')
    .first()
  let previous = ''
  let same = 0
  await expect
    .poll(
      async () => {
        const current = await canvas.evaluate((node: HTMLCanvasElement) =>
          node.toDataURL()
        )
        same = current === previous ? same + 1 : 0
        previous = current
        const isBlank = await canvas.evaluate((node: HTMLCanvasElement) => {
          const { data } = node
            .getContext('2d')!
            .getImageData(0, 0, node.width, node.height)
          return new Set(new Uint32Array(data.buffer)).size < 3
        })
        return !isBlank && same >= 2
      },
      { intervals: [100] }
    )
    .toBe(true)
}

test('keeps the edges between two amounts', async ({ page }) => {
  const errors = await open(page, 'filter-range')
  const items = itemsOf(page, 'Transfers')
  await expect(items).toHaveCount(88)
  const button = page.getByRole('button', { name: /^Filter\b/ })
  const amount = page
    .getByRole('group', { name: 'Transfers', exact: true })
    .getByRole('group', { name: 'Amount' })
  const from = amount.getByRole('slider', { name: 'From' })
  const to = amount.getByRole('slider', { name: 'To' })

  // The mouse moves the closest handle.
  const start = (await from.boundingBox())!
  const end = (await to.boundingBox())!
  const y = start.y + start.height / 2
  await page.mouse.move(start.x + start.width / 2, y)
  await page.mouse.down()
  await page.mouse.move((start.x + end.x) / 2, y, { steps: 4 })
  await page.mouse.up()
  await expect(button).toHaveText('Filter, 1 range')
  await expect.poll(() => items.count()).toBeLessThan(88)
  const halved = await items.count()

  // The keyboard goes on from there, and Home opens the range again.
  await from.press('PageUp')
  await from.press('PageUp')
  await expect.poll(() => items.count()).toBeLessThan(halved)
  await page.getByLabel('Fade the rest').check()
  await expect(items).toHaveCount(88)
  await page.getByLabel('Fade the rest').uncheck()
  await from.press('Home')
  await expect(items).toHaveCount(88)
  await expect(button).toHaveText('Filter')

  // Lonely accounts come back without the option.
  await from.press('End')
  await expect.poll(() => items.count()).toBeLessThan(halved)
  const few = await items.count()
  await page.getByLabel('Without lonely accounts').uncheck()
  await expect.poll(() => items.count()).toBeGreaterThan(few)
  await expect(page.getByText('Von 500 bis Ende')).toBeVisible()
  expect(errors).toEqual([])
})

test('hides, keeps a selection and undoes each step', async ({ page }) => {
  const errors = await open(page, 'hide-nodes')
  const name = 'Office network'
  const items = itemsOf(page, name)
  await expect(items).toHaveCount(41)
  const graph = page.getByRole('group', { name, exact: true })
  const list = graph.getByRole('listbox', { name: 'Nodes and edges' })
  const note = graph.getByRole('status').filter({ hasText: 'hidden' })

  await firstPicture(page, name)
  // The keyboard opens the menu at the firewall.
  await list.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Hide', exact: true }).press('Enter')
  await expect(note).toHaveText('1 hidden')
  await expect.poll(() => items.count()).toBe(38)

  const button = page.getByRole('button', { name: 'Show only the selection' })
  await expect(button).toBeDisabled()
  await list.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await button.click()
  await expect(items).toHaveCount(1)
  await graph.getByRole('button', { name: 'Undo' }).click()
  await expect(note).toHaveText('1 hidden')
  await graph.getByRole('button', { name: 'Show all' }).press('Enter')
  await expect(items).toHaveCount(41)
  await expect(note).toHaveCount(0)

  // The second graph starts without its three cameras.
  await expect(itemsOf(page, 'Büronetz')).toHaveCount(35)
  await page.getByRole('button', { name: 'Alle zeigen' }).click()
  await expect(itemsOf(page, 'Büronetz')).toHaveCount(41)
  expect(errors).toEqual([])
})

test('colors and sizes by the chosen fields', async ({ page }) => {
  const errors = await open(page, 'style-picker')
  const items = itemsOf(page, 'Papers')
  const all = 48
  await expect(items).toHaveCount(all)
  const picker = page.getByRole('group', { name: 'Appearance' })
  const color = picker.getByRole('combobox', { name: 'Color' })
  await expect(color).toHaveValue('Field')
  await expect(picker.getByRole('combobox', { name: 'Size' })).toHaveValue(
    'Citations'
  )
  // Only numbers can set the size.
  await expect(
    picker.getByRole('combobox', { name: 'Size' }).getByRole('option')
  ).toHaveText([
    'None',
    'Year',
    'Citations',
    'Strength of the link',
    'Connections'
  ])
  const vision = picker.getByRole('button', { name: 'Vision' })
  await vision.click()
  await expect(items.filter({ hasText: 'Segments' })).toHaveCount(0)
  // The next choice brings another legend and shows everything again.
  await color.selectOption('Connections')
  await expect(vision).toHaveCount(0)
  await expect(items).toHaveCount(all)
  await picker.getByRole('slider', { name: 'From' }).press('PageUp')
  await expect.poll(() => items.count()).toBeLessThan(all)

  const german = page.getByRole('group', { name: 'Darstellung' })
  await german.getByRole('combobox', { name: 'Farbe' }).selectOption('Fach')
  await german.getByRole('combobox', { name: 'Größe' }).selectOption('Jahr')
  await expect(page.getByText('Farbe: field, Größe: year')).toBeVisible()
  expect(errors).toEqual([])
})

test('works without React and keeps hidden items in a saved view', async ({
  page
}) => {
  const errors = await open(page, 'narrow-down-without-react')
  const state = page.getByLabel('Last change')
  const press = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  await press('Only the south')
  await expect(state).toHaveText(
    'Hidden: Blue Lake, Long Lake, Round Lake, Stone Lake, Reed Lake'
  )
  await press('Undo the last step')
  await expect(state).toHaveText('Hidden: nothing')
  await press('Without Deep Lake')
  await press('Save the view')
  await expect(state).toHaveText('Saved with 1 hidden')
  await press('Every lake')
  await press('Back to the saved view')
  await expect(state).toHaveText('Hidden: Deep Lake')
  await press('Shallow lakes only, or all')
  await expect(state).toHaveText('Depth: 0 to 50')
  await press('Color by country or depth')
  await expect(page.getByRole('button', { name: 'North' })).toBeVisible()
  await press('Translate')
  await expect(page.getByText('1 ausgeblendet')).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Farbe' })).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, userAgent, hasTouch, isMobile } = devices['Pixel 5']!
  test.use({ viewport, userAgent, hasTouch, isMobile })
  test('moves a handle with a tap', async ({ page }) => {
    const errors = await open(page, 'filter-range')
    // The lists start closed here, because they would cover the graph.
    await page.getByRole('button', { name: /^Filter\b/ }).tap()
    const amount = page
      .getByRole('group', { name: 'Transfers', exact: true })
      .getByRole('group', { name: 'Amount' })
    const to = amount.getByRole('slider', { name: 'To' })
    const start = (await amount
      .getByRole('slider', { name: 'From' })
      .boundingBox())!
    const end = (await to.boundingBox())!
    await page.touchscreen.tap(
      start.x + (end.x - start.x) * 0.7,
      end.y + end.height / 2
    )
    await expect(page.getByRole('button', { name: /^Filter\b/ })).toHaveText(
      'Filter, 1 range'
    )
    expect((await to.boundingBox())!.x).toBeLessThan(end.x)
    expect(errors).toEqual([])
  })
})
