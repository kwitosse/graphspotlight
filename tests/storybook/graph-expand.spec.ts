import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page, story: string) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )
  return errors
}

test('opens neighbors in parts, closes them and goes back', async ({
  page
}) => {
  const errors = await open(page, 'open-neighbors')
  const opened = page.getByLabel('Opened')
  await page.getByLabel('Buttons on all nodes').check()
  // One of the 64 papers is there from the start.
  await page
    .getByRole('button', { name: 'Show neighbors: Ada Moreau +63' })
    .click()
  await expect(opened).toHaveText('ada')
  const more = page.getByRole('button', {
    name: 'Show more neighbors: Ada Moreau'
  })
  await expect(more).toHaveText('+51')
  // Changes in quick succession are one step, so wait until this one counts.
  await page.waitForTimeout(1_000)
  // The keyboard reaches the button as well.
  await more.press('Enter')
  await expect(more).toHaveText('+39')

  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(more).toHaveText('+51')
  await page.getByRole('button', { name: 'Close all' }).click()
  await expect(opened).toHaveText('Nothing')
  await expect(
    page.getByRole('button', { name: 'Show neighbors: Ada Moreau +63' })
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('keeps the keyboard at the node until all neighbors are there', async ({
  page
}) => {
  const errors = await open(page, 'open-neighbors')
  await page.getByLabel('Buttons on all nodes').check()
  const show = page.getByRole('button', { name: /^Show.* Ada Moreau/ })
  const hide = page.getByRole('button', { name: 'Hide neighbors: Ada Moreau' })
  await show.focus()
  while ((await hide.count()) === 0 || (await show.count()) > 0) {
    await expect(show).toBeFocused()
    const before = await show.textContent()
    await page.keyboard.press('Enter')
    await expect(show.filter({ hasText: before! })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Stop/ })).toHaveCount(0)
  }
  await expect(hide).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(
    page.getByText('63 neighbors of Ada Moreau hidden')
  ).toBeAttached()
  await expect(show).toBeFocused()
  expect(errors).toEqual([])
})

test('says that loading failed and tries again', async ({ page }) => {
  const errors = await open(page, 'open-neighbors')
  await page.getByLabel('Without a connection').check()
  await page.getByRole('button', { name: 'What did Ben write?' }).click()
  const retry = page.getByRole('button', {
    name: 'Loading failed. Try again: Ben Okafor'
  })
  await expect(retry).toHaveAttribute('title', 'No connection')
  await page.getByLabel('Without a connection').uncheck()
  await retry.click()
  await expect(page.getByLabel('Opened')).toHaveText('ben')
  await expect(retry).toHaveCount(0)
  expect(errors).toEqual([])
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'open-neighbors-without-react')
  await page.getByRole('button', { name: 'Open the first number' }).click()
  await page.getByRole('button', { name: 'Show neighbors: 2' }).click()
  await expect(
    page.getByRole('button', { name: 'Show neighbors: 5' })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Close all numbers' }).click()
  await expect(
    page.getByRole('button', { name: 'Show neighbors: 5' })
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Only with a double click' }).click()
  await expect(page.getByRole('button', { name: /neighbors: \d/ })).toHaveCount(
    0
  )
  expect(errors).toEqual([])
})
