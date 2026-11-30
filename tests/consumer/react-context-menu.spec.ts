import { expect, test } from '@playwright/test'

test('picks node, edge and canvas at their positions before and after changing camera', async ({
  page
}) => {
  await page.goto('/?demo=context-menu')
  const surface = page.getByRole('img', { name: 'Context action graph' })
  const action = page.getByRole('button', { name: 'Inspect target' })
  await expect(surface.locator('canvas').first()).toBeVisible()
  for (const zoom of [1, 1.5]) {
    if (zoom !== 1)
      await page.getByRole('button', { name: 'Change camera' }).click()
    const rectangle = (await surface.boundingBox())!
    const project = (x: number) => ({
      x: rectangle.x + rectangle.width / 2 + (x - (zoom === 1 ? 0 : 18)) * zoom,
      y: rectangle.y + rectangle.height / 2 - (zoom === 1 ? 0 : 11) * zoom
    })
    for (const [target, p] of [
      ['Node source', project(-95)],
      ['Edge link', project(0)],
      ['Canvas', { x: rectangle.x + 12, y: rectangle.y + 12 }]
    ] as const) {
      await page.mouse.click(p.x, p.y, { button: 'right' })
      await expect(action).toBeFocused()
      await action.click()
      await expect(page.getByRole('status')).toHaveText(`${target} (pointer)`)
      await expect(surface).toBeFocused()
    }
  }
})

test('opens graph actions by keyboard and restores graph focus on Escape', async ({
  page
}) => {
  await page.goto('/?demo=context-menu')
  const surface = page.getByRole('img', { name: 'Context action graph' })
  const action = page.getByRole('button', { name: 'Inspect target' })
  await surface.focus()
  await page.keyboard.press('Shift+F10')
  await expect(action).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(action).toHaveCount(0)
  await expect(surface).toBeFocused()
  await page.keyboard.press('Shift+F10')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Canvas (keyboard)')
})
