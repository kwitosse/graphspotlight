import { expect, test } from '@playwright/test'

test('hovers and clicks in the graph change the page around it', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=graph-events--react-to-clicks&viewMode=story'
  )
  const canvas = page.locator('.example-stage canvas').first()
  const status = page.locator('.example-stage .status')
  const watchlist = page.getByRole('table', { name: 'Your watchlist' })
  await expect(watchlist).toHaveText('Inception2010')
  const box = (await canvas.boundingBox())!
  // Scan the row of The Matrix, as a person would look for it.
  const y = box.y + box.height * 0.33
  let x = box.x + box.width * 0.3
  for (; x < box.x + box.width * 0.5; x += 8) {
    await page.mouse.move(x, y)
    if ((await status.innerText()).startsWith('The Matrix')) break
  }
  await expect(status).toHaveText('The Matrix came out in 1999.')
  await page.mouse.click(x, y)
  await expect(watchlist).toContainText('The Matrix1999')
  await page.mouse.click(x, y)
  await expect(watchlist).toHaveText('Inception2010')
})

test('thousands of nodes draw and zoom', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=large-graph--draw-thousands-of-nodes&viewMode=story'
  )
  const surface = page.getByRole('img', { name: 'Articles by topic' })
  const status = page.locator('.example-stage .status')
  await expect(status).toContainText('5,000 articles')
  const before = await surface.screenshot()
  await surface.hover()
  await page.mouse.wheel(0, -400)
  await expect
    .poll(async () => (await surface.screenshot()).equals(before))
    .toBe(false)
  await page.getByRole('radio', { name: '10,000' }).check()
  await expect(status).toContainText('10,000 articles')
})
