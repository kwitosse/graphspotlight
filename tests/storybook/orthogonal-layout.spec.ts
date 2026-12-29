import { expect, test } from '@playwright/test'

test('a schema switches between any direction, layers and areas', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=orthogonal-layout--shop-tables&viewMode=story'
  )
  const canvas = page.locator('.surface canvas').first()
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
  const status = page.locator('.example-stage [role="status"]')
  await expect(status).toContainText('side by side')
  const pictures = new Set([await settled()])
  const expectNewPicture = async () => {
    await expect.poll(async () => pictures.has(await settled())).toBe(false)
    pictures.add(await settled())
  }
  await page.getByRole('checkbox', { name: 'Group by area' }).check()
  await expectNewPicture()
  await page.getByRole('radio', { name: 'In layers' }).check({ force: true })
  await expect(status).toContainText('above the tables')
  await expectNewPicture()
})
