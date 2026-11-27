import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page) => {
  await page.goto('/vanilla/investigation-story/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  return page.locator('#story')
}
const steps = (page: Page) =>
  page.getByRole('list', { name: 'Story steps' }).getByRole('button')

test('a receiver follows the sample story with buttons and keyboard, then resets', async ({
  page
}) => {
  const story = await open(page)
  const startUrl = page.url()
  const startCamera = await story.getAttribute('data-camera')
  await page.getByRole('button', { name: 'Open sample story' }).click()
  await expect(
    page.getByRole('heading', { level: 2, name: 'Why checkout requests stall' })
  ).toBeVisible()
  await expect(page.locator('#diagnosis')).toContainText(
    'All 4 steps match the loaded data and codecs'
  )
  await expect(steps(page)).toHaveCount(4)
  // Opening a story does not move the camera; only navigation does.
  await expect(story).toHaveAttribute('data-camera', startCamera!)

  const sourceVersion = await story.getAttribute('data-source-version')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(story).toHaveAttribute('data-index', '0')
  await expect(page.locator('#step-title')).toHaveText(
    '1. Checkout traffic at a glance'
  )
  await expect(page.locator('#step-summary')).toContainText(
    'Service inventory 2026-11-27'
  )
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(story).toHaveAttribute('data-index', '1')
  await expect(page.locator('#step-summary')).toContainText(
    'gateway-orders-slow, gateway-orders-fast'
  )
  await expect(page.locator('#step-summary')).toContainText(
    '“Legacy route, cost 8” on edge gateway-orders-slow'
  )
  await expect(story).toHaveAttribute('data-camera', '0.0,-90.0@1.500')

  // Keyboard: arrows on the focused step list move through the story.
  await steps(page).nth(1).focus()
  await page.keyboard.press('ArrowRight')
  await expect(story).toHaveAttribute('data-index', '2')
  await expect(steps(page).nth(2)).toBeFocused()
  await expect(steps(page).nth(2)).toHaveAttribute('aria-current', 'step')
  await page.keyboard.press('ArrowRight')
  await expect(story).toHaveAttribute('data-index', '3')
  await expect(page.locator('#step-summary')).toContainText(
    'hide-team:Commerce'
  )
  await expect(
    page.getByRole('button', { name: 'Next', exact: true })
  ).toBeDisabled()
  await page.keyboard.press('ArrowLeft')
  await expect(story).toHaveAttribute('data-index', '2')
  await expect(page.locator('#step-summary')).toContainText('Filters')
  await expect(page.locator('#step-summary')).not.toContainText(
    'hide-team:Commerce'
  )
  // Every step is an entry of the one SavedViewHistory.
  await expect(story).toHaveAttribute('data-history-entries', '5')

  await page.keyboard.press('Home')
  await expect(story).toHaveAttribute('data-index', '-1')
  await expect(story).toHaveAttribute('data-camera', startCamera!)
  await expect(page.locator('#diagnosis')).toContainText('Reset')
  // Navigation changed positions only through saved view restore; the story
  // never touches the URL.
  expect(page.url()).toBe(startUrl)
  expect(
    Number(await story.getAttribute('data-source-version'))
  ).toBeGreaterThanOrEqual(Number(sourceVersion))
})

test('changed data is explained and confirmed before a stale step is restored', async ({
  page
}) => {
  const story = await open(page)
  await page.getByRole('button', { name: 'Open sample story' }).click()
  await page
    .getByRole('button', { name: 'Load newer data (Ledger retired)' })
    .click()
  await expect(page.locator('#data-state')).toContainText(
    'Ledger retired): 8 services'
  )
  await expect(page.locator('#diagnosis')).toContainText(
    'different node or edge IDs'
  )
  await expect(steps(page).nth(2)).toContainText('changed data')
  const camera = await story.getAttribute('data-camera')
  const notes = await story.getAttribute('data-notes-revision')
  await steps(page).nth(2).click()
  await expect(story).toHaveAttribute('data-last-result', 'needs-confirmation')
  await expect(page.locator('#diagnosis')).toContainText(
    'Nothing was changed yet'
  )
  await expect(page.locator('#diagnosis')).toContainText(
    'the loaded data ("Service inventory 2026-12-04 (Ledger retired)")'
  )
  await expect(
    page.locator('#diagnosis [data-code="missing-nodes"]')
  ).toContainText('ledger')
  await expect(
    page.locator('#diagnosis [data-code="missing-annotation-anchors"]')
  ).toContainText('cycle')
  await expect(story).toHaveAttribute('data-camera', camera!)
  await expect(story).toHaveAttribute('data-notes-revision', notes!)

  await page
    .getByRole('button', { name: 'Apply anyway, skip missing items' })
    .click()
  await expect(story).toHaveAttribute('data-last-result', 'applied')
  await expect(story).toHaveAttribute('data-index', '2')
  await expect(page.locator('#diagnosis')).toContainText(
    'Missing items were skipped'
  )
  await expect(page.locator('#confirm')).toBeHidden()

  await page.getByRole('button', { name: 'Load original data' }).click()
  await steps(page).nth(2).click()
  await expect(story).toHaveAttribute('data-last-result', 'applied')
})

test('an unknown codec and a malformed file are rejected before any mutation', async ({
  page
}) => {
  const story = await open(page)
  await page
    .getByRole('button', { name: 'Open story from a newer app version' })
    .click()
  await expect(page.locator('#diagnosis')).toContainText('marked blocked')
  await expect(steps(page).nth(3)).toContainText('blocked')
  const before = {
    camera: await story.getAttribute('data-camera'),
    version: await story.getAttribute('data-source-version'),
    notes: await story.getAttribute('data-notes-revision'),
    history: await story.getAttribute('data-history-entries')
  }
  await steps(page).nth(3).click()
  await expect(story).toHaveAttribute('data-last-result', 'blocked')
  await expect(
    page.locator('#diagnosis [data-code="unknown-filter-codec"]')
  ).toContainText('example.hide-team.v2')
  await expect(page.locator('#confirm')).toBeHidden()
  expect({
    camera: await story.getAttribute('data-camera'),
    version: await story.getAttribute('data-source-version'),
    notes: await story.getAttribute('data-notes-revision'),
    history: await story.getAttribute('data-history-entries')
  }).toEqual(before)

  await page
    .getByLabel('Or paste story JSON')
    .fill('{"format":"graphora.investigation-story","version":7}')
  await page.getByRole('button', { name: 'Check and open pasted JSON' }).click()
  await expect(story).toHaveAttribute('data-last-result', 'rejected')
  await expect(page.locator('#diagnosis')).toContainText(
    'version 7 (this app reads version 1)'
  )
  // The previously opened story stays open.
  await expect(steps(page)).toHaveCount(4)
})

test('an authored story round-trips through local JSON and opens for the reader', async ({
  page
}) => {
  const story = await open(page)
  await page.locator('#graph').click({ position: { x: 5, y: 5 } })
  await page.getByLabel('Step title').fill('Whole graph')
  await page.getByLabel('Explanation').fill('Start here.')
  await page.getByLabel('Note text').fill('Camera centre note')
  await page.getByLabel('Anchor note to').selectOption('world')
  await page.getByRole('button', { name: 'Add current view as step' }).click()
  await expect(page.locator('#author-status')).toContainText('1 step captured')
  await page.getByRole('button', { name: 'Export story JSON' }).click()
  await expect(page.locator('#author-status')).toContainText(
    'nothing is uploaded'
  )
  const json = await page.getByLabel('Or paste story JSON').inputValue()
  expect(JSON.parse(json)).toMatchObject({
    format: 'graphora.investigation-story',
    version: 1,
    steps: [{ title: 'Whole graph' }]
  })
  expect(json).not.toContain('API gateway')
  const download = page.waitForEvent('download')
  await page
    .getByRole('link', { name: 'Download investigation-story.json' })
    .click()
  expect((await download).suggestedFilename()).toBe('investigation-story.json')
  await page.getByRole('button', { name: 'Check and open pasted JSON' }).click()
  await expect(page.locator('#diagnosis')).toContainText('All 1 steps match')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.locator('#step-summary')).toContainText(
    '“Camera centre note” on world'
  )
  await expect(story).toHaveAttribute('data-index', '0')
})
