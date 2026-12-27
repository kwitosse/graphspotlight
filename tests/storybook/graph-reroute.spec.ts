import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('routes the edges of a dragged node again and undoes it', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(
    '/storybook/iframe.html?id=react-building-blocks--reroute-on-drag&viewMode=story'
  )
  const graph = page.getByLabel('From the script to the premiere', {
    exact: true
  })
  const canvas = graph.locator('canvas').first()
  const undo = page.getByRole('button', { name: 'Undo the move' })
  const again = page.getByLabel('Route edges again')
  const start = await pictureSettled(canvas)

  const isActive = async (x: number, y: number) => {
    const box = (await canvas.boundingBox())!
    await page.mouse.move(box.x + x, box.y + y)
    return canvas.evaluate(
      (element) => getComputedStyle(element).cursor === 'pointer'
    )
  }
  const drag = async () => {
    const box = (await canvas.boundingBox())!
    const found = await findNode()
    await page.mouse.move(box.x + found.x, box.y + found.y)
    await page.mouse.down()
    await page.mouse.move(box.x + found.x + 30, box.y + found.y + 60, {
      steps: 4
    })
    await page.mouse.up()
    await page.mouse.move(box.x + 2, box.y + 2)
    await expect(undo).toBeEnabled()
    return pictureSettled(canvas)
  }
  /** A node, and not one of the thin lines, near the middle. */
  const findNode = async () => {
    const box = (await canvas.boundingBox())!
    for (let y = 40; y < box.height - 90; y += 12)
      for (let x = Math.round(box.width * 0.35); x < box.width * 0.6; x += 12) {
        if (!(await isActive(x, y))) continue
        const around = [
          await isActive(x - 8, y),
          await isActive(x + 8, y),
          await isActive(x, y - 8),
          await isActive(x, y + 8)
        ]
        if (around.every(Boolean)) return { x, y }
      }
    throw new Error('Expected a node in the middle of the graph.')
  }

  const routed = await drag()
  expect(routed).not.toBe(start)
  await undo.click()
  await expect.poll(() => pictureSettled(canvas)).toBe(start)

  await again.uncheck()
  const straight = await drag()
  expect(straight).not.toBe(routed)
  await undo.click()
  await expect.poll(() => pictureSettled(canvas)).toBe(start)
  expect(errors).toEqual([])
})
