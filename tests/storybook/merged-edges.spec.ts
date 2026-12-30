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

test('lists the edges of a line, opens it and selects alike', async ({
  page
}) => {
  const errors = await open(page, 'merged-edges')
  const graph = page.getByRole('group', { name: 'Payments', exact: true })
  const list = graph.getByRole('listbox', { name: 'Nodes and edges' })
  // Eight accounts and eleven lines instead of 145 payments.
  await expect(list.getByRole('option')).toHaveCount(19)

  await list.focus()
  await page.keyboard.press('End')
  // The last line has only one edge, so there is nothing to open.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Space')
  await expect(graph.getByText('Edges (22)')).toBeVisible()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Show 22 edges' }).click()
  await expect(list.getByRole('option')).toHaveCount(40)
  await graph.getByRole('button', { name: /^Back/ }).click()
  await expect(list.getByRole('option')).toHaveCount(19)

  await list.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+F10')
  await page
    .getByRole('menuitem', { name: 'Select all 3 with Kind: Person' })
    .click()
  await expect(graph.getByRole('option', { selected: true })).toHaveCount(3)

  await page.getByRole('checkbox', { name: 'One line for each kind' }).check()
  await expect(list.getByRole('option')).toHaveCount(28)
  await page.getByRole('checkbox', { name: 'One line for each kind' }).uncheck()
  // Two companies pay each other, so two of the eleven lines become one.
  const bothWays = page.getByRole('checkbox', {
    name: 'One line for both directions'
  })
  await bothWays.check()
  await expect(list.getByRole('option')).toHaveCount(18)
  await bothWays.uncheck()
  await expect(list.getByRole('option')).toHaveCount(19)
  await page.getByRole('checkbox', { name: 'Merge edges' }).uncheck()
  // The list holds up to 100 of the 153 nodes and edges.
  await expect(list.getByRole('option')).toHaveCount(100)
  expect(errors).toEqual([])
})

test('opens lines from outside, with texts of the app', async ({ page }) => {
  const errors = await open(page, 'merged-edges')
  const opened = page.getByLabel('Offene Linien')
  await page.getByRole('button', { name: 'Zahlungen von Nora zeigen' }).click()
  await expect(opened).toHaveText('1')
  await page
    .getByRole('group', { name: 'Zahlungen', exact: true })
    .locator('canvas')
    .click({ button: 'right', position: { x: 8, y: 8 } })
  await expect(
    page.getByRole('menuitem', { name: 'Alles auswählen' })
  ).toBeVisible()
  await page.getByRole('menuitem', { name: 'Alle zusammenfassen' }).click()
  await expect(opened).toHaveText('0')
  expect(errors).toEqual([])
})

test('saves the graph as a file', async ({ page }) => {
  const errors = await open(page, 'merged-edges')
  const canvas = page
    .getByRole('group', { name: 'Zahlungen', exact: true })
    .locator('canvas')
  for (const [entry, name, start] of [
    ['Als PNG speichern', 'zahlungen.png', '\x89PNG'],
    ['Als SVG speichern', 'zahlungen.svg', '<svg']
  ] as const) {
    await canvas.click({ button: 'right', position: { x: 8, y: 8 } })
    const saved = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: entry }).click()
    const file = await saved
    expect(file.suggestedFilename()).toBe(name)
    const content = await readFile(await file.path(), 'latin1')
    expect(content.slice(0, 200)).toContain(start)
    expect(content.length).toBeGreaterThan(5_000)
  }
  expect(errors).toEqual([])
})

test('merges edges without React', async ({ page }) => {
  const errors = await open(page, 'merged-edges-without-react')
  const change = page.getByLabel('Last change')
  await page.getByRole('button', { name: 'Show the calls to the cart' }).click()
  await expect(change).toHaveText('Open: Shop to Cart')
  await page.getByRole('button', { name: 'Merge them again' }).click()
  await expect(change).toHaveText('Open: none')
  await page.getByRole('button', { name: 'Separate failed calls' }).click()
  await page
    .getByRole('button', { name: 'Only lines for ten calls or more' })
    .click()
  await expect(change).toHaveText('Open: none')
  expect(errors).toEqual([])
})
