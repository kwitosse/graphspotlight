import { expect, test } from '@playwright/test'

test('cards make room for one that opens, and go back', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--growing-cards&viewMode=story'
  )
  const graph = page.getByLabel('A morning in the bakery', { exact: true })
  const cards = graph.locator('details')
  const boxes = () =>
    cards.evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect()
        return { x, y, width, height }
      })
    )
  const overlaps = async () => {
    const all = await boxes()
    return all.flatMap((a, index) =>
      all
        .slice(index + 1)
        .filter(
          (b) =>
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height
        )
    ).length
  }
  const dough = cards.getByText('Knead the dough', { exact: true })
  await expect(dough).toBeVisible()
  await expect.poll(overlaps).toBe(0)
  const before = await boxes()
  const button = await dough.boundingBox()
  await dough.click()
  await expect.poll(async () => (await boxes())[1]!.height).toBeGreaterThan(80)
  await expect
    .poll(async () => (await boxes())[3]!.y)
    .toBeGreaterThan(before[3]!.y + 40)
  expect(await overlaps()).toBe(0)
  // The part that was clicked stays under the pointer.
  expect((await dough.boundingBox())!.y).toBeCloseTo(button!.y, 0)
  await dough.click()
  await expect.poll(boxes).toEqual(before)

  await page.getByLabel('Make room for open cards').uncheck()
  await dough.click()
  await expect.poll(overlaps).toBeGreaterThan(0)
  expect(errors).toEqual([])
})
