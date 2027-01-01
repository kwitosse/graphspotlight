import { expect, test, type Page } from '@playwright/test'

const open = (page: Page, story: string) =>
  page.goto(
    `/storybook/iframe.html?id=react-building-blocks--${story}&viewMode=story`
  )

test('a large graph opens in groups and looks like the page', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, 'graph-overview')
  const graph = page.getByLabel('A parcel network', { exact: true })
  const items = graph.locator('[data-graphspotlight-item-list]')
  await expect(items).toContainText('Around Depot')
  const canvas = graph.locator('canvas').first()
  /** The corner of the picture, which shows its background. */
  const corner = () =>
    canvas.evaluate((element: HTMLCanvasElement) => [
      ...element.getContext('2d')!.getImageData(2, 2, 1, 1).data
    ])
  await expect.poll(corner).toEqual([255, 255, 255, 255])
  await page.getByLabel('Dark page').check()
  await expect.poll(corner).toEqual([15, 23, 42, 255])

  await page.getByLabel('Show', { exact: true }).selectOption('Groups by region')
  await expect(items).toContainText('Islands')
  await expect(items).not.toContainText('Around')
  await page.getByLabel('Show', { exact: true }).selectOption('Every node')
  await expect(items).toContainText('Depot 1')
  await expect(items).not.toContainText('Islands')
  expect(errors).toEqual([])
})

test('the overview works without React', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await open(page, 'overview-without-react')
  const shown = page.getByRole('status')
  await expect(shown).toHaveText('12 nodes and groups')
  await page.getByLabel('Show chapters').uncheck()
  await expect(shown).toHaveText('480 nodes and groups')
  await page.getByLabel('Show chapters').check()
  await expect(shown).toHaveText('12 nodes and groups')
  expect(errors).toEqual([])
})
