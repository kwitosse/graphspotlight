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

test('answers questions about what the filter leaves', async ({ page }) => {
  const errors = await open(page, 'analysis')
  const graph = page.getByRole('group', { name: 'Company', exact: true })
  const panel = graph.getByRole('group', { name: 'Analysis', exact: true })
  const question = panel.getByRole('combobox', { name: 'Analysis' })
  const entries = panel.getByRole('listitem')
  await expect(panel).toContainText('Exact · All 24 nodes')
  await expect(entries).toHaveCount(10)
  await expect(entries.first()).toContainText('Will')

  // The way to a node, with the keyboard.
  await entries.first().getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(
    graph.getByRole('option', { name: /^Will/, selected: true })
  ).toBeAttached()

  // Every question gives an answer.
  const choices = await question.getByRole('option').allTextContents()
  expect(choices).toHaveLength(9)
  for (const label of choices.slice(1)) {
    await question.selectOption({ label })
    await expect(panel.getByRole('status')).toContainText('All 24 nodes')
    await expect(entries.first()).toBeVisible()
  }
  await question.selectOption('parts')
  await expect(panel).toContainText('No, there are 2 parts')
  await expect(entries).toHaveCount(2)

  // The kitchen is the second part.
  await graph.getByRole('button', { name: /^Filter/ }).click()
  await page.getByRole('checkbox', { name: /^Kitchen/ }).uncheck()
  await expect(panel).toContainText('22 visible of 24 nodes')
  await expect(panel).toContainText('Yes, every node is connected')

  await graph.getByRole('button', { name: /^Back/ }).click()
  await expect(panel).toContainText('No, there are 2 parts')
  await question.selectOption('')
  await expect(entries).toHaveCount(0)
  expect(errors).toEqual([])
})

test('gives the answer to the style picker and the table', async ({ page }) => {
  const errors = await open(page, 'analysis')
  const panel = page.getByRole('group', { name: 'Auswertung', exact: true })
  const answer = page.getByLabel('Letzte Antwort')
  await expect(answer).toHaveText('connectors: estimated')
  await expect(panel).toContainText(
    'Geschätzt aus 12 Personen · alle 24 Personen'
  )
  const style = page.getByRole('group', { name: 'Darstellung', exact: true })
  await expect(style.getByRole('combobox', { name: 'Größe' })).toHaveValue(
    'analysis:connectors'
  )
  await expect(
    page.getByRole('columnheader', { name: 'Verbindende' })
  ).toBeAttached()

  await page.getByRole('button', { name: 'Wer gehört zusammen?' }).click()
  await expect(answer).toHaveText('groups: estimated')
  await expect(style.getByRole('combobox', { name: 'Farbe' })).toHaveValue(
    'analysis:groups'
  )
  await page.getByRole('button', { name: 'Antwort wegnehmen' }).click()
  await expect(answer).toHaveText('keine')
  await expect(style.getByRole('combobox', { name: 'Farbe' })).toHaveValue(
    'team'
  )

  // Tara is in a closed group.
  await panel.getByRole('combobox').selectOption('time')
  await expect(panel.getByRole('listitem')).toHaveCount(10)
  await panel.getByRole('combobox').selectOption('connectors')
  await panel.getByRole('button', { name: /^Sven/ }).click()
  await expect(
    page.getByRole('option', { name: /^Sven/, selected: true })
  ).toBeAttached()
  expect(errors).toEqual([])
})

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors = await open(page, 'analysis')
  const graph = page.getByRole('group', { name: 'Company on a phone' })
  const panel = graph.getByRole('group', { name: 'Analysis', exact: true })
  await expect(panel).toContainText('lose the rest of the graph')
  await expect(panel.getByRole('listitem').first()).toBeHidden()
  const outer = (await graph.boundingBox())!
  const inner = (await panel.boundingBox())!
  expect(inner.height).toBeLessThan(outer.height * 0.6)
  await panel.getByText(/^Top /).click()
  await expect(panel.getByRole('listitem').first()).toBeVisible()
  // The press can scroll the page.
  const around = (await graph.boundingBox())!
  const opened = (await panel.boundingBox())!
  expect(opened.y).toBeGreaterThanOrEqual(around.y)
  expect(opened.x + opened.width).toBeLessThanOrEqual(around.x + around.width)
  // The list would hide the chosen node.
  await panel.getByRole('listitem').first().getByRole('button').press('Enter')
  await expect(panel.getByRole('listitem').first()).toBeHidden()
  await expect(panel.locator('summary')).toBeFocused()
  expect(errors).toEqual([])
})

test('works without React and stops a slow question', async ({ page }) => {
  const errors = await open(page, 'analysis-without-react')
  const panel = page.getByRole('group', { name: 'Analysis', exact: true })
  const state = page.getByLabel('Last change')
  await expect(state).toContainText('weak-points')
  await panel.getByRole('combobox').selectOption('slow')
  await expect(panel).toContainText('Working …')
  await panel.getByRole('button', { name: 'Stop' }).click()
  await expect(panel).toContainText('Stopped.')

  await page.getByRole('button', { name: 'Is it one network?' }).click()
  await expect(state).toHaveText('parts: No, there are 2 separate networks.')
  await panel.getByRole('combobox').selectOption('leaks')
  await expect(panel.getByRole('listitem').first()).toHaveText('Mill — Market9')
  await panel.getByRole('combobox').selectOption('districts')
  await expect(panel).toContainText('North crew')
  await panel.getByRole('combobox').selectOption('names')
  await expect(panel).toContainText('Estimate from 6 nodes')
  await panel.getByRole('combobox').selectOption('flow')
  await expect(panel).toContainText('Incomplete, from 3 nodes')
  await panel.getByRole('button', { name: /^Spring/ }).click()
  await expect(state).toHaveText('Selected Spring')
  await page.getByRole('button', { name: 'Translate' }).click()
  await expect(
    page.getByRole('group', { name: 'Auswertung', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Take the answer away' }).click()
  await expect(state).toHaveText('No answer')
  expect(errors).toEqual([])
})
