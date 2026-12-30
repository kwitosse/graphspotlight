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
const bakery = (page: Page) => {
  const graph = page.getByRole('group', { name: 'A bakery' })
  return {
    graph,
    panel: graph.getByRole('group', { name: 'Views', exact: true }),
    /** The button that closes a room. A closed one is a node. */
    room: (name: string) =>
      graph.getByRole('button', { name, exact: true }).first()
  }
}

test('saves a view and opens it after a reload', async ({ page }) => {
  const errors = await open(page, 'saved-views')
  const { panel, room } = bakery(page)
  await panel.getByRole('button', { name: '+ Save view' }).press('Enter')
  await expect(panel.getByLabel('Name')).toBeFocused()
  await page.keyboard.type('All rooms')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Stored views')).toHaveText('All rooms')

  await expect(room('Shop')).toHaveAttribute('aria-expanded', 'true')
  await room('Shop').click()
  await expect(room('Shop')).toHaveCount(0)
  await panel.getByRole('button', { name: '+ Save view' }).click()
  await page.keyboard.type('Without the shop')
  await page.keyboard.press('Enter')

  await panel.getByRole('button', { name: 'All rooms' }).click()
  await expect(room('Shop')).toHaveAttribute('aria-expanded', 'true')
  await panel.getByRole('button', { name: 'Go back' }).click()
  await expect(room('Shop')).toHaveCount(0)

  await page.reload()
  await panel.getByRole('button', { name: 'All rooms' }).press('Enter')
  await expect(room('Shop')).toHaveAttribute('aria-expanded', 'true')
  await panel.getByRole('button', { name: 'Without the shop' }).press('Enter')
  await expect(room('Shop')).toHaveCount(0)

  await panel.getByRole('button', { name: 'Delete' }).press('Enter')
  await expect(page.getByLabel('Stored views')).toHaveText('All rooms')
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Stored views')).toHaveText(
    'All rooms, Without the shop'
  )
  await page.getByRole('button', { name: 'Forget all views' }).click()
  await expect(page.getByLabel('Stored views')).toHaveText('No views stored')
  expect(errors).toEqual([])
})

test('is one step of the history', async ({ page }) => {
  await open(page, 'saved-views')
  const { graph, panel, room } = bakery(page)
  await expect(room('Shop')).toBeVisible()
  await page.getByRole('button', { name: 'Save without asking' }).click()
  await room('Shop').click()
  await expect(room('Shop')).toHaveCount(0)
  await room('Storage').click()
  // The next steps wait until the graph has come to rest.
  await expect(room('Storage')).toHaveCount(0)
  await page.waitForTimeout(600)
  await panel.getByRole('button', { name: 'View 1', exact: true }).click()
  await expect(room('Shop')).toHaveAttribute('aria-expanded', 'true')
  await graph.getByRole('button', { name: 'Steps' }).click()
  await expect(graph.locator('[aria-current="step"]')).toHaveText(
    'Opened the view View 1'
  )
  await graph.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(room('Shop')).toHaveCount(0)
  await expect(room('Storage')).toHaveCount(0)
})

test('publishes views that visitors only open', async ({ page }) => {
  const errors = await open(page, 'saved-views-without-react')
  const panel = page.getByRole('group', { name: 'Views', exact: true })
  await expect(panel.getByRole('button', { name: '+ Save view' })).toBeVisible()
  await expect(async () => {
    await page.getByRole('button', { name: 'Add an example' }).click()
    await expect(page.getByLabel('State')).toHaveText('1 views', {
      timeout: 500
    })
  }).toPass()
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByLabel('State')).toContainText('1 views in')
  await expect(panel.locator('[aria-current]')).toHaveText('At the crane')
  await panel.getByRole('button', { name: 'At the crane' }).click()
  await expect(panel).toContainText('Opened At the crane')
  await expect(panel.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, userAgent, hasTouch } = devices['Pixel 7']
  test.use({ viewport, userAgent, hasTouch })
  test('starts closed and gets out of the way after a choice', async ({
    page
  }) => {
    await open(page, 'saved-views')
    const { panel, room } = bakery(page)
    await expect(room('Shop')).toBeVisible()
    await page.getByRole('button', { name: 'Save without asking' }).tap()
    const title = panel.getByRole('button', { name: /^Views/ })
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await title.tap()
    await panel.getByRole('button', { name: 'View 1', exact: true }).tap()
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await expect(title).toContainText('View 1')
  })
})
