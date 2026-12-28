import { expect, test } from '@playwright/test'

test('each rule changes the picture of a network', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    '/storybook/iframe.html?id=organic-rules--line-up-in-a-network&viewMode=story'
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
  for (const [rule, words] of [
    ['Keep each kind together', 'each kind stays together'],
    ['Databases on one line', 'the servers are between'],
    ['Apps on top, databases below', 'Rules: each kind stays together.'],
    ['Keep each kind together', 'No rules']
  ]) {
    await page.getByRole('checkbox', { name: rule }).click()
    await expect(status).toContainText(words!)
    await expect.poll(async () => pictures.has(await settled())).toBe(false)
    pictures.add(await settled())
  }
})
