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

test('goes through the changes with the keyboard and switches versions', async ({
  page
}) => {
  const errors = await open(page, 'changes')
  const graph = page.getByRole('group', { name: 'Services of the shop' })
  const panel = graph.getByRole('group', { name: 'Changes', exact: true })
  const items = (name: string) =>
    graph
      .getByRole('listbox', { name: 'Nodes and edges' })
      .getByRole('option', { name, exact: true })
  await expect(page.getByLabel('Differences')).toHaveText(
    '5 services and 5 calls differ'
  )
  await expect(
    panel.getByRole('button', { name: 'Changes, New 5, Removed 3, Changed 2' })
  ).toHaveAttribute('aria-expanded', 'true')
  // Removed items are only in the picture.
  await expect(items('Report job')).toHaveCount(0)

  const next = panel.getByRole('button', { name: 'Next change' })
  await next.press('Enter')
  await expect(panel.getByRole('heading')).toHaveText('Queue')
  await expect(next).toBeFocused()
  await panel.getByRole('button', { name: /Sign-in$/ }).press('Enter')
  await expect(panel).toContainText('Login → Sign-in')
  await expect(panel).toContainText('Platform → Security')
  await expect(panel.getByRole('status')).toHaveText(
    'Changed: Sign-in, 10 of 10'
  )

  await panel.getByRole('button', { name: 'Before' }).click()
  await expect(items('Queue')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Both' }).click()
  await expect(items('Queue')).toHaveCount(1)
  await panel.getByLabel('Unchanged').selectOption('hide')
  await expect(items('Website')).toHaveCount(0)

  await page.getByLabel('Compare with January').uncheck()
  await expect(panel).toBeHidden()
  await expect(items('Website')).toHaveCount(1)
  await expect(page.getByLabel('Differences')).toHaveText('Nothing to compare.')
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, hasTouch, isMobile } = devices['Pixel 7']
  test.use({ viewport, hasTouch, isMobile })
  test('starts closed and closes the list when a change is chosen', async ({
    page
  }) => {
    const errors = await open(page, 'changes')
    const graph = page.getByRole('group', { name: 'Services of the shop' })
    const panel = graph.getByRole('group', { name: 'Changes', exact: true })
    const title = panel.getByRole('button', { name: /^Changes, / })
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await title.tap()
    await panel
      .getByRole('button', { name: /Reviews$/ })
      .first()
      .tap()
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await expect(panel.getByRole('heading')).toHaveText('Reviews')
    expect(errors).toEqual([])
  })
})

test('compares without React', async ({ page }) => {
  const errors = await open(page, 'changes-without-react')
  await page.getByRole('button', { name: 'Change the project' }).click()
  await expect(page.getByLabel('State')).toHaveText(
    '1 new, 1 removed, 1 changed, 2 steps differ'
  )
  const panel = page.getByRole('group', { name: 'Changes', exact: true })
  await panel
    .getByRole('button', { name: /Print$/ })
    .first()
    .click()
  await expect(panel).toContainText('100 → 500')
  await page.getByRole('button', { name: 'Show how it was' }).click()
  await expect(panel.getByRole('button', { name: 'Before' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(errors).toEqual([])
})
