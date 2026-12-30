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
const newspaper = (page: Page) => {
  const graph = page.getByRole('group', { name: 'A newspaper' })
  return {
    graph,
    panel: graph.getByRole('group', { name: 'Layout', exact: true })
  }
}

test('arranges the graph and keeps the choice after a reload', async ({
  page
}) => {
  const errors = await open(page, 'layout-picker')
  const { panel } = newspaper(page)
  const current = panel.locator('[aria-current]')
  await expect(current).toContainText('Original')
  await panel.getByRole('button', { name: 'Top to bottom' }).press('Enter')
  await expect(current).toContainText('Top to bottom')
  await expect(current).toBeFocused()
  await expect(page.getByLabel('Stored layout')).toHaveText('top-down')

  await page.reload()
  await expect(current).toContainText('Top to bottom')
  await page.getByRole('button', { name: 'Show the way of the news' }).click()
  await expect(current).toContainText('Left to right')
  await panel.getByRole('button', { name: 'Original' }).click()
  await expect(page.getByLabel('Stored layout')).toHaveText('Original')
  expect(errors).toEqual([])
})

test('is a step of the history', async ({ page }) => {
  await open(page, 'layout-picker')
  const { graph, panel } = newspaper(page)
  await expect(graph.getByRole('button', { name: 'Steps' })).toBeVisible()
  await page.waitForTimeout(600)
  await panel.getByRole('button', { name: 'Circle' }).click()
  await graph.getByRole('button', { name: 'Steps' }).click()
  await expect(graph.locator('[aria-current="step"]')).toHaveText(
    'Layout: Circle'
  )
  await graph.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(panel.locator('[aria-current]')).toContainText('Original')
})

test('offers a layout of the app in another language', async ({ page }) => {
  const errors = await open(page, 'layout-picker')
  const panel = page.getByRole('group', { name: 'Anordnung' })
  await panel.getByRole('button', { name: 'Alphabet' }).click()
  await expect(panel.locator('[aria-current]')).toContainText('Alphabet')
  await panel.getByRole('button', { name: 'Ringe' }).click()
  await expect(panel.getByRole('status')).toHaveText('Ringe')
  expect(errors).toEqual([])
})

test('works without React', async ({ page }) => {
  const errors = await open(page, 'layout-picker-without-react')
  await page.getByRole('button', { name: 'Show the ring' }).click()
  await expect(page.getByLabel('State')).toHaveText('circle is ready')
  const panel = page.getByRole('group', { name: 'Layout', exact: true })
  await expect(panel.locator('[aria-current]')).toContainText('Circle')
  await page.getByRole('button', { name: 'Offer less' }).click()
  await expect(panel.getByRole('listitem')).toHaveCount(2)
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  const { viewport, userAgent, hasTouch } = devices['Pixel 7']
  test.use({ viewport, userAgent, hasTouch })
  test('starts closed and gets out of the way after a choice', async ({
    page
  }) => {
    await open(page, 'layout-picker')
    const { panel } = newspaper(page)
    const title = panel.getByRole('button', { name: /^Layout/ })
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await title.tap()
    await panel.getByRole('button', { name: 'Rings' }).tap()
    await expect(title).toHaveAttribute('aria-expanded', 'false')
    await expect(title).toContainText('Rings')
  })
})
