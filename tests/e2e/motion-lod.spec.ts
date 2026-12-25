import { expect, test, type Page } from '@playwright/test'

async function state(page: Page) {
  return JSON.parse(
    (await page.locator('#motion-status').getAttribute('data-state'))!
  ) as { detail: { moving: boolean; nodeVisuals: string }; version: number }
}
async function centerPixel(page: Page) {
  return page.locator('#graph canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const ratio = canvas.width / canvas.clientWidth
    return [
      ...canvas
        .getContext('2d')!
        .getImageData(
          (canvas.clientWidth / 2 - 165) * ratio,
          canvas.height / 2,
          1,
          1
        ).data
    ]
  })
}
test('overlapping motion owners choose real custom fallback pixels, picking, export and focused detail', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/node-shapes/')
  await page
    .getByRole('button', { name: 'Custom visuals', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Automatic detail', exact: true })
    .click()
  const version = (await state(page)).version
  await expect.poll(() => centerPixel(page)).toEqual([248, 250, 255, 255])
  await page
    .getByRole('button', { name: 'Motion owner A', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Motion owner B', exact: true })
    .click()
  await expect.poll(() => centerPixel(page)).toEqual([52, 85, 239, 255])
  // The buttons are below the graph, so using them can scroll it away.
  await page.locator('#graph canvas').scrollIntoViewIfNeeded()
  const bounds = (await page.locator('#graph canvas').boundingBox())!
  await page.mouse.click(
    bounds.x + bounds.width / 2 - 165,
    bounds.y + bounds.height / 2
  )
  await expect(page.locator('#picked')).toHaveText('Node: circle')
  await page.getByRole('button', { name: 'Export bitmap', exact: true }).click()
  expect(await page.locator('#download').getAttribute('href')).toBe(
    await page
      .locator('#graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  )
  await page
    .getByRole('button', { name: 'Toggle circle focus', exact: true })
    .click()
  await expect.poll(() => centerPixel(page)).toEqual([248, 250, 255, 255])
  await page
    .getByRole('button', { name: 'Toggle circle focus', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Motion owner A', exact: true })
    .click()
  expect((await state(page)).detail.moving).toBe(true)
  await expect.poll(() => centerPixel(page)).toEqual([52, 85, 239, 255])
  await page
    .getByRole('button', { name: 'Motion owner B', exact: true })
    .click()
  await expect.poll(() => centerPixel(page)).toEqual([248, 250, 255, 255])
  expect((await state(page)).detail.moving).toBe(false)
  expect((await state(page)).version).toBe(version)
  expect(errors).toEqual([])
})

test('actual native wheel and pan motion restore steady policy independently without source writes', async ({
  page
}) => {
  await page.goto('/vanilla/node-shapes/')
  await page
    .getByRole('button', { name: 'Automatic detail', exact: true })
    .click()
  const version = (await state(page)).version
  const moving = await page
    .locator('#graph canvas')
    .evaluate(async (canvas) => {
      canvas.dispatchEvent(
        new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: -1,
          clientX: 400,
          clientY: 400
        })
      )
      await new Promise(requestAnimationFrame)
      return JSON.parse(
        document.querySelector<HTMLOutputElement>('#motion-status')!.dataset
          .state!
      ).detail.moving
    })
  expect(moving).toBe(true)
  await page.locator('#graph').evaluate((graph) => graph.scrollIntoView())
  const bounds = (await page.locator('#graph canvas').boundingBox())!
  await page.mouse.move(bounds.x + 30, bounds.y + 30)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 55, bounds.y + 55)
  await expect.poll(async () => (await state(page)).detail.moving).toBe(true)
  await page.waitForTimeout(180)
  expect((await state(page)).detail.moving).toBe(true)
  await page.mouse.up()
  await expect.poll(async () => (await state(page)).detail.moving).toBe(false)
  expect((await state(page)).version).toBe(version)
})
