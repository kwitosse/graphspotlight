import { expect, test } from '@playwright/test'
import { pictureSettled } from '../e2e/support/paint.js'

test('switches tools, goes down a pile and selects neighbors', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=selection-tools--selection-tools&viewMode=story'
  )
  const graph = page.getByRole('group', { name: 'Pinboard' })
  await graph.scrollIntoViewIfNeeded()
  await pictureSettled(graph.locator('canvas').first())
  // The first view shows all notes around this place, at the largest zoom.
  const zoom = 1.25
  const center = { x: 5, y: 15 }
  // Clicks on buttons further down scroll the page.
  const at = async (x: number, y: number) => {
    const box = (await graph.boundingBox())!
    return [
      box.x + box.width / 2 + (x - center.x) * zoom,
      box.y + box.height / 2 + (y - center.y) * zoom
    ] as const
  }
  const status = page.getByRole('status').filter({ hasText: /elected/ })
  const tool = (name: string) => page.getByRole('button', { name, exact: true })
  const { keyboard, mouse } = page

  await mouse.click(...(await at(10, -55)))
  await expect(status).toHaveText('Selected: Dates')
  await keyboard.down('Alt')
  await mouse.click(...(await at(10, -55)))
  await expect(status).toHaveText('Selected: Budget')
  await mouse.click(...(await at(10, -55)))
  await expect(status).toHaveText('Selected: Sketch')
  await keyboard.up('Alt')
  await tool('Budget').click()
  await expect(status).toHaveText('Selected: Budget')

  await mouse.click(...(await at(200, -60)))
  await tool('Select neighbors').click()
  await expect(status).toHaveText('Selected: Build, Dates, Launch')

  // The background draws a rectangle, and with the space bar the board moves.
  await mouse.move(...(await at(-280, 40)))
  await mouse.down()
  await mouse.move(...(await at(-90, 140)), { steps: 4 })
  await mouse.up()
  await expect(status).toHaveText('Selected: Risks')
  await keyboard.down('Space')
  await expect(tool('hand')).toHaveAttribute('aria-pressed', 'true')
  await mouse.move(...(await at(-190, 90)))
  await mouse.down()
  await mouse.move(...(await at(-150, 60)), { steps: 4 })
  await mouse.up()
  await keyboard.up('Space')
  await expect(tool('select')).toHaveAttribute('aria-pressed', 'true')
  await mouse.click(...(await at(240, -90)))
  await expect(status).toHaveText('Selected: Build')
  await keyboard.press('h')
  await expect(tool('hand')).toHaveAttribute('aria-pressed', 'true')
})
