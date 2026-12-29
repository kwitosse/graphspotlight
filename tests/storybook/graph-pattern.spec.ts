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

test('finds more places like the selected nodes', async ({ page }) => {
  const errors = await open(page, 'find-pattern')
  const graph = page.getByRole('group', { name: 'Customers', exact: true })
  const panel = graph.getByRole('group', { name: 'Find pattern', exact: true })
  const status = panel.getByRole('status')
  // With the keyboard, and without losing the focus.
  await panel.getByRole('button', { name: 'Find more like this' }).focus()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('2 more places like this')
  await expect(status).toBeFocused()
  await expect(panel.getByRole('listitem')).toHaveCount(2)

  // Without the type, two people at one address with other accounts fit as well.
  await panel.getByRole('checkbox', { name: /^Type/ }).uncheck()
  await expect(panel.getByRole('checkbox', { name: /^Type/ })).toBeFocused()
  await panel.getByRole('checkbox', { name: /^Type/ }).check()

  await panel.getByRole('button', { name: 'Next place' }).click()
  await expect(status).toHaveText('Place 2 of 3')
  await panel.getByRole('button', { name: 'Finn Lorenz' }).click()
  await expect(
    graph.getByRole('option', { name: /^Finn Lorenz/, selected: true })
  ).toBeAttached()

  await graph.getByRole('button', { name: /^Back/ }).click()
  await graph.getByRole('button', { name: /^Back/ }).click()
  await graph.getByRole('button', { name: /^Forward/ }).click()
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('searches for shapes and starts from a menu', async ({ page }) => {
  const errors = await open(page, 'find-pattern')
  const graph = page.getByRole('group', { name: 'Transfers', exact: true })
  await graph.getByRole('button', { name: 'Find pattern' }).click()
  const panel = graph.getByRole('group', { name: 'Find pattern', exact: true })
  const status = panel.getByRole('status')
  for (const [shape, text] of [
    ['Triangles', '2 places'],
    ['Stars', '2 places'],
    ['Rings', '3 places']
  ] as const) {
    await panel.getByRole('button', { name: shape }).click()
    await expect(status).toHaveText(text)
  }
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel).toBeHidden()
  expect(errors).toEqual([])
})

test('uses own fields and opens a closed group', async ({ page }) => {
  const errors = await open(page, 'find-pattern')
  const panel = page.getByRole('group', { name: 'Muster suchen', exact: true })
  const found = page.getByLabel('Gefunden')
  await page.getByRole('button', { name: 'Große Zahlungen in Folge' }).click()
  await expect(found).toContainText('C1, C2, C3')
  await expect(
    panel.getByRole('checkbox', { name: /^Größe der Zahlung/ })
  ).toBeChecked()
  await page.getByRole('button', { name: 'Geld im Kreis' }).click()
  await expect(found).toHaveText('rings: 3, complete, alle')
  await panel.getByRole('button', { name: 'E1, E2, E3' }).click()
  await panel.getByRole('button', { name: 'E2', exact: true }).click()
  await expect(
    page.getByRole('option', { name: /^E2/, selected: true })
  ).toBeAttached()
  await page.getByRole('button', { name: 'Suche beenden' }).click()
  await expect(found).toHaveText('keine Suche')
  expect(errors).toEqual([])
})

test('leaves room for the graph on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = await open(page, 'find-pattern')
  const graph = page.getByRole('group', { name: 'Transfers on a phone' })
  await graph.getByRole('button', { name: 'Find pattern' }).click()
  const panel = graph.getByRole('group', { name: 'Find pattern', exact: true })
  await panel.getByRole('button', { name: 'Triangles' }).click()
  await expect(panel.getByRole('status')).toHaveText('2 places')
  const outer = (await graph.boundingBox())!
  const inner = (await panel.boundingBox())!
  expect(inner.height).toBeLessThan(outer.height * 0.45)
  expect(inner.y).toBeGreaterThan(outer.y + outer.height / 2)
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width)
  expect(errors).toEqual([])
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'find-pattern-without-react')
  const panel = page.getByRole('group', { name: 'Find parts', exact: true })
  const found = page.getByLabel('Found', { exact: true })
  await expect(found).toHaveText('4 places, complete')
  for (const [name, text] of [
    ['Leaky gaskets', '2 places, complete'],
    ['Pumps in a row', '4 places, complete'],
    ['Oldest motor', '1 places, complete']
  ] as const) {
    await panel.getByRole('button', { name }).click()
    await expect(found).toHaveText(text)
  }
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(found).toHaveText('No search')
  expect(errors).toEqual([])
})
