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
const concert = (page: Page) => {
  const graph = page.getByRole('group', { name: 'Plan of a concert' })
  return {
    graph,
    panel: graph.getByRole('group', { name: 'Notes', exact: true })
  }
}

test('works through the notes with the keyboard', async ({ page }) => {
  const errors = await open(page, 'notes')
  const { panel } = concert(page)
  await expect(panel.getByRole('listitem')).toHaveCount(5)
  await panel.getByLabel('State').selectOption('open')
  await expect(panel.getByRole('listitem')).toHaveCount(4)
  await panel.getByLabel('Sort').selectOption('newest')
  await expect(panel.getByRole('listitem').first()).toContainText('it rains')

  await panel.getByRole('button', { name: /generator/ }).press('Enter')
  await panel.getByRole('button', { name: 'Mark as done' }).press('Enter')
  await expect(panel.getByRole('listitem')).toHaveCount(3)
  await expect(panel.getByRole('button', { name: /^Notes/ })).toContainText(
    '3 open'
  )

  // The generator stands at the power supply, which is still selected.
  await panel.getByRole('button', { name: 'Add note' }).press('Enter')
  await expect(panel).toContainText('At Power')
  await expect(panel.getByLabel('Text')).toBeFocused()
  await page.keyboard.type('Ask the city for a second line.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByLabel('Stored notes')).toHaveText('6 notes stored')
  const added = panel.getByRole('button', { name: /second line/ })
  await expect(added).toBeFocused()

  await panel.getByRole('button', { name: 'Delete' }).press('Enter')
  await expect(page.getByLabel('Stored notes')).toHaveText('5 notes stored')
  await panel.getByRole('button', { name: 'Undo' }).press('Enter')
  await expect(added).toBeFocused()

  await page.getByRole('button', { name: 'Go to the cable' }).click()
  await expect(panel.locator('[aria-current]')).toContainText('cable')
  expect(errors).toEqual([])
})

test('opens, drags and shrinks a note in the graph', async ({ page }) => {
  const errors = await open(page, 'notes')
  const { graph, panel } = concert(page)
  await panel.getByRole('button', { name: /generator/ }).click()
  const shrink = panel.getByRole('button', { name: 'Shrink', exact: true })
  await expect(shrink).toBeVisible()
  /** The paper is the only dark red area of this size. */
  const findPaper = () =>
    graph
      .locator('canvas')
      .first()
      .evaluate((element) => {
        const canvas = element as HTMLCanvasElement
        const { width, height } = canvas
        const { data } = canvas
          .getContext('2d')!
          .getImageData(0, 0, width, height)
        let [count, x, y] = [0, 0, 0]
        for (let index = 0; index < data.length; index += 4)
          if (
            data[index] === 0xb9 &&
            data[index + 1] === 0x1c &&
            data[index + 2] === 0x1c
          ) {
            count++
            x += (index / 4) % width
            y += Math.floor(index / 4 / width)
          }
        const scale = canvas.getBoundingClientRect().width / width
        // Some browsers have several pixels per unit of the page.
        const area = count * scale ** 2
        return { area, x: (x / count) * scale, y: (y / count) * scale }
      })
  const paper = await findPaper()
  expect(paper.area).toBeGreaterThan(5000)
  const box = (await graph.locator('canvas').first().boundingBox())!
  await page.mouse.move(box.x + paper.x, box.y + paper.y)
  await page.mouse.down()
  await page.mouse.move(box.x + paper.x + 30, box.y + paper.y - 40, {
    steps: 4
  })
  await page.mouse.up()
  await expect
    .poll(async () => (await findPaper()).y)
    .toBeLessThan(paper.y - 25)
  await expect(shrink).toBeVisible()
  const moved = await findPaper()
  await page.mouse.click(box.x + moved.x, box.y + moved.y)
  await expect(panel.getByRole('button', { name: 'Show text' })).toBeVisible()
  await expect.poll(async () => (await findPaper()).area).toBeLessThan(3000)
  expect(errors).toEqual([])
})

test('adds a note from the context menu', async ({ page }) => {
  const errors = await open(page, 'notes')
  const { graph, panel } = concert(page)
  await expect(panel.getByRole('listitem')).toHaveCount(5)
  // An empty place in the middle, above the nodes.
  const box = (await graph.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + 30, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Add a note' }).click()
  await expect(panel).toContainText('In the middle of the view')
  await page.keyboard.press('Escape')
  await expect(panel.getByRole('button', { name: 'Add note' })).toBeFocused()
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, hasTouch, isMobile } = devices['Pixel 7']
  test.use({ viewport, hasTouch, isMobile })
  test('starts closed and closes the list when a note is chosen', async ({
    page
  }) => {
    const errors = await open(page, 'notes')
    const { panel } = concert(page)
    const title = panel.getByRole('button', { name: /^Notes/ })
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await title.tap()
    await panel.getByRole('button', { name: /generator/ }).tap()
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    expect(errors).toEqual([])
  })
})

test('only shows notes next to the graph in German', async ({ page }) => {
  const errors = await open(page, 'notes')
  const panel = page.getByRole('group', { name: 'Notizen', exact: true })
  await expect(panel.getByRole('listitem')).toHaveCount(4)
  await expect(panel).toContainText('Frage · Tickets · Mira · 06.05.2027')
  await expect(
    panel.getByRole('button', { name: 'Notiz hinzufügen' })
  ).toBeHidden()
  expect(errors).toEqual([])
})

test('shares notes with the drawing tools without React', async ({ page }) => {
  const errors = await open(page, 'notes-without-react')
  const panel = page.getByRole('group', { name: 'Notes', exact: true })
  await page.getByRole('button', { name: 'Show the brakes' }).click()
  await panel.getByRole('button', { name: 'Mark as done' }).click()
  await expect(page.getByLabel('State', { exact: true }).last()).toHaveText(
    '1 of 1 done'
  )
  await page.getByRole('button', { name: 'Write about the chain' }).click()
  await panel.getByLabel('Text').fill('Oil it')
  await panel.getByRole('button', { name: 'Save' }).click()
  await expect(panel.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'Only read from now on' }).click()
  await expect(panel.getByRole('button', { name: 'Add note' })).toBeHidden()
  expect(errors).toEqual([])
})
