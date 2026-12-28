import { expect, test, type Page } from '@playwright/test'

const settled = async (page: Page) => {
  const canvas = page.locator('.surface canvas').first()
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

test('each team of an org chart takes its own shape', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=org-chart-layout--teams-and-assistants&viewMode=story'
  )
  const status = page.locator('.example-stage [role="status"]')
  await expect(page.locator('.surface canvas').first()).toBeVisible()
  const pictures = new Set([await settled(page)])
  for (const [choice, words] of [
    ['Below each other', 'below each other'],
    ['Two columns', 'in two columns'],
    ['Side by side', 'side by side']
  ]) {
    await page.getByRole('radio', { name: choice }).check({ force: true })
    await expect(status).toHaveText(`All teams: ${words}.`)
    await expect.poll(async () => pictures.has(await settled(page))).toBe(false)
    pictures.add(await settled(page))
  }
  // The keyboard reaches the head of a team, too.
  await page.getByRole('radio', { name: 'Automatic' }).check({ force: true })
  await settled(page)
  const list = page.getByRole('listbox')
  await list.focus()
  await page.keyboard.press('Home')
  for (let step = 0; step < 30; step++) {
    const active = await list.getAttribute('aria-activedescendant')
    if (
      (await page.locator(`[id="${active}"]`).textContent())?.startsWith(
        'Bakery'
      )
    )
      break
    await page.keyboard.press('ArrowDown')
  }
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Bakery: chosen by the layout.')
  const before = await settled(page)
  await page.getByRole('radio', { name: 'Side by side' }).check({ force: true })
  await expect(status).toHaveText('Bakery: side by side.')
  await expect.poll(async () => (await settled(page)) !== before).toBe(true)
})
