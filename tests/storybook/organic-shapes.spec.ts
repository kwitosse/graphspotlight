import { expect, test } from '@playwright/test'

test('each shape changes the picture of a network', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    '/storybook/iframe.html?id=organic-shapes--office-network&viewMode=story'
  )
  const canvas = page.locator('.surface canvas').first()
  const status = page.locator('.example-stage [role="status"].status')
  await expect(canvas).toBeVisible()
  const settled = async () => {
    let last = ''
    await expect
      .poll(async () => {
        const previous = last
        last = await canvas.evaluate((node: HTMLCanvasElement) =>
          node.toDataURL()
        )
        return last === previous
      })
      .toBe(true)
    return last
  }
  const pictures = new Set([await settled()])
  for (const [name, words] of [
    ['Sort devices by type', 'stars, chains, rings'],
    ['Rings', 'Clear shapes for stars, chains.'],
    ['Chains', 'Clear shapes for stars.'],
    ['Stars', 'No shapes']
  ]) {
    await page.getByRole('checkbox', { name }).click()
    await expect(status).toContainText(words!)
    await expect.poll(async () => pictures.has(await settled())).toBe(false)
    pictures.add(await settled())
  }
})
