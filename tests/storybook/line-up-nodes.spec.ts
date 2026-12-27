import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('lines up a room with its neighbor and shows the line', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=line-up-nodes--line-up-nodes&viewMode=story'
  )
  const graph = page.getByRole('group', { name: 'Rooms' })
  await graph.scrollIntoViewIfNeeded()
  await pictureSettled(graph.locator('canvas').first())
  const box = (await graph.boundingBox())!
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  // The hall goes below the dining room, 3 pixels beside its center.
  await page.mouse.move(middle.x - 150, middle.y + 80)
  await page.mouse.down()
  await page.mouse.move(middle.x + 23, middle.y + 160, { steps: 6 })
  const guides = graph.locator('[data-graphspotlight-guides] path')
  await expect(guides).toHaveAttribute('stroke', '#0f766e')
  await expect(guides).toHaveAttribute('d', /^M[\d.]+ [\d.]+V/)
  const lines = await graph
    .locator('[data-graphspotlight-guides]')
    .boundingBox()
  expect(lines!.x).toBeCloseTo(box.x, 0)
  expect(lines!.y).toBeCloseTo(box.y, 0)
  await page.mouse.up()
  await expect(guides).toHaveCount(0)
})
