import { expect, test, type Page } from '@playwright/test'

const open = (page: Page, story: string) =>
  page.goto(
    `/storybook/iframe.html?id=follow-new-nodes--${story}&viewMode=story`
  )
/** Changes with every move of the drawing. */
const picture = (page: Page) =>
  page
    .locator('canvas')
    .first()
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
/** Whether something is drawn in the right part of the view, but not cut off. */
const reachesRight = (page: Page) =>
  page
    .locator('canvas')
    .first()
    .evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas
      const context = canvas.getContext('2d')!
      const drawn = (from: number, to: number) => {
        const x = Math.round(from * width)
        const { data } = context.getImageData(
          x,
          0,
          Math.round(to * width) - x,
          height
        )
        const [r, g, b] = data
        for (let i = 0; i < data.length; i += 4)
          if (data[i] !== r || data[i + 1] !== g || data[i + 2] !== b)
            return true
        return false
      }
      return drawn(0.75, 0.97) && !drawn(0.985, 1)
    })
async function drag(page: Page, name: string, role: 'group' | 'img') {
  const { x, y, width, height } = (await page
    .getByRole(role, { name })
    .boundingBox())!
  await page.mouse.move(x + width / 2, y + height - 20)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + 60, y + height - 30, { steps: 4 })
  await page.mouse.up()
}

test('follows a live run until a person pans', async ({ page }) => {
  await open(page, 'follow-live-data')
  await page.getByRole('button', { name: 'Start run' }).click()
  // A slow browser can skip numbers between two looks.
  await expect(page.getByRole('status')).toContainText(
    /^(1[4-9]|[2-9]\d) steps/
  )
  await expect(page.getByRole('status')).toContainText('follows')
  await page.getByRole('button', { name: 'Pause run' }).click()
  await expect.poll(() => reachesRight(page)).toBe(true)

  await drag(page, 'Steps of a run', 'group')
  await expect(page.getByRole('status')).toContainText('stays')
  // The new steps are drawn outside of the view.
  const before = await picture(page)
  for (let i = 0; i < 3; i++)
    await page.getByRole('button', { name: 'Add step' }).click()
  await page.waitForTimeout(700)
  expect(await reachesRight(page)).toBe(false)

  await page.getByRole('button', { name: 'Follow the run' }).click()
  await expect(page.getByRole('status')).toContainText('follows')
  // The first of them still fits next to the last step.
  for (let i = 0; i < 6; i++)
    await page.getByRole('button', { name: 'Add step' }).click()
  await expect.poll(() => reachesRight(page)).toBe(true)
  expect(await picture(page)).not.toBe(before)
})

test('follows in plain TypeScript', async ({ page }) => {
  await open(page, 'follow-in-type-script')
  const add = page.getByRole('button', { name: 'Add stop' })
  for (let i = 0; i < 12; i++) await add.click()
  await expect.poll(() => reachesRight(page)).toBe(true)
  await drag(page, 'Delivery route', 'img')
  await expect(page.getByRole('status')).toHaveText('The camera stays.')
})
