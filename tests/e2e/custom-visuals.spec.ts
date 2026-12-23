import { expect, test, type Page } from '@playwright/test'

test.use({ deviceScaleFactor: 2 })

async function pixel(page: Page, x: number, y: number) {
  return page.locator('#graph canvas').evaluate(
    (element, point) => {
      const canvas = element as HTMLCanvasElement
      const ratio = canvas.width / canvas.clientWidth
      return [
        ...canvas
          .getContext('2d')!
          .getImageData(
            (canvas.clientWidth / 2 + point.x) * ratio,
            (canvas.clientHeight / 2 + point.y) * ratio,
            1,
            1
          ).data
      ]
    },
    { x, y }
  )
}
async function click(page: Page, x: number, y: number) {
  const box = (await page.locator('#graph canvas').boundingBox())!
  await page.mouse.click(box.x + box.width / 2 + x, box.y + box.height / 2 + y)
}

test('custom Canvas node holes and off-path edge badges share painted and indexed hit bounds', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/node-shapes/')
  await page
    .getByRole('button', { name: 'Custom visuals', exact: true })
    .click()
  await expect.poll(() => pixel(page, -165, 0)).toEqual([248, 250, 255, 255])
  await click(page, -165, 0)
  await expect(page.locator('#picked')).toHaveText('Canvas')
  expect(await pixel(page, -145, 0)).toEqual([52, 85, 239, 255])
  await click(page, -145, 0)
  await expect(page.locator('#picked')).toHaveText('Node: circle')
  expect(await pixel(page, -110, -18)).toEqual([190, 18, 60, 255])
  await click(page, -110, -18)
  await expect(page.locator('#picked')).toHaveText('Edge: line')
  await page.getByRole('button', { name: 'Move edge badge' }).click()
  await expect.poll(() => pixel(page, -110, -45)).toEqual([190, 18, 60, 255])
  await click(page, -110, -45)
  await expect(page.locator('#picked')).toHaveText('Edge: line')
  await click(page, -110, -18)
  await expect(page.locator('#picked')).toHaveText('Canvas')
  await page.getByRole('button', { name: 'Export bitmap' }).click()
  expect(await page.locator('#download').getAttribute('href')).toBe(
    await page
      .locator('#graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  )
  expect(errors).toEqual([])
})

test('zoom and reduced-detail fallback keep custom drawings and picking aligned', async ({
  page
}) => {
  await page.goto('/vanilla/node-shapes/')
  await page
    .getByRole('button', { name: 'Custom visuals', exact: true })
    .click()
  await page.getByRole('button', { name: 'Toggle zoom' }).click()
  await expect.poll(() => pixel(page, -247.5, 0)).toEqual([248, 250, 255, 255])
  await click(page, -247.5, 0)
  await expect(page.locator('#picked')).toHaveText('Canvas')
  expect(await pixel(page, -217.5, 0)).toEqual([52, 85, 239, 255])
  await click(page, -217.5, 0)
  await expect(page.locator('#picked')).toHaveText('Node: circle')
  await page.getByRole('button', { name: 'Reduce detail' }).click()
  await expect.poll(() => pixel(page, -247.5, 0)).toEqual([52, 85, 239, 255])
  await click(page, -247.5, 0)
  await expect(page.locator('#picked')).toHaveText('Node: circle')
  await page.getByRole('button', { name: 'Reduce detail' }).click()
  await expect.poll(() => pixel(page, -247.5, 0)).toEqual([248, 250, 255, 255])
  await page
    .getByRole('button', { name: 'Custom visuals', exact: true })
    .click()
  await expect.poll(() => pixel(page, -247.5, 0)).toEqual([52, 85, 239, 255])
})
