import { expect, test } from '@playwright/test'

test('a family tree turns around and names the closest relatives', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=family-tree-layout--two-marriages&viewMode=story'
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
  const pictures = new Set([await settled()])
  for (const name of ['On the right', 'Above']) {
    await page.getByRole('radio', { name }).check({ force: true })
    await expect.poll(async () => pictures.has(await settled())).toBe(false)
    pictures.add(await settled())
  }
  const list = page.getByRole('listbox')
  await list.focus()
  await page.keyboard.press('Home')
  for (let step = 0; step < 40; step++) {
    const active = await list.getAttribute('aria-activedescendant')
    const text = await page.locator(`[id="${active}"]`).textContent()
    if (text?.startsWith('Rosa')) break
    await page.keyboard.press('ArrowDown')
  }
  await page.keyboard.press('Enter')
  await expect(page.locator('.example-stage [role="status"]')).toHaveText(
    'Rosa: child of Otto and Clara, partner of Karl and Milan, parent of Tom and Lena and Max.'
  )
})
