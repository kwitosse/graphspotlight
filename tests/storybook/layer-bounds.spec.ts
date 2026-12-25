import { expect, test } from '@playwright/test'

test('makes room for a drawing that is larger than the nodes', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layer-bounds--keep-a-drawing-in-view&viewMode=story'
  )
  const canvas = page.getByRole('img', { name: 'Cities in Europe' })
  /** Whether the area reaches the top or bottom edge of the view. */
  const cutOff = () =>
    canvas
      .locator('canvas')
      .first()
      .evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext('2d')!
        const middle = Math.floor(element.width / 2)
        const pixel = (y: number) =>
          context.getImageData(middle, y, 1, 1).data.join()
        return [1, element.height - 2].map(
          (y) => pixel(y) === '219,234,254,255'
        )
      })
  const status = page.getByRole('status')
  await expect(status).toContainText(
    'The view makes room for 320 by 220 from -160, -110 and 28 pixels'
  )
  await expect.poll(cutOff).toEqual([false, false])
  await page.getByLabel('Make room for the area').uncheck()
  await expect(status).toHaveText('The view only makes room for the nodes.')
  await expect.poll(cutOff).toEqual([true, true])
})
