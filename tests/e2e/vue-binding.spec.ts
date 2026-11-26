import { expect, test, type Page } from '@playwright/test'

type NodeScreen = { id: string; screen: { x: number; y: number } | null }

async function nodeScreen(page: Page, id: string) {
  const status = page.locator('#vue-status')
  await expect(status).toHaveAttribute('data-positions', new RegExp(`"${id}"`))
  const nodes = JSON.parse(
    (await status.getAttribute('data-positions'))!
  ) as NodeScreen[]
  return nodes.find((node) => node.id === id)!.screen!
}

test('Vue binding mounts, updates, selects, resizes and disposes one engine', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.text().includes('[Vue warn]')) errors.push(message.text())
  })
  await page.goto('/vue/basic/')
  const status = page.locator('#vue-status')
  const surface = page.getByRole('img', { name: 'Vue service graph example' })
  await expect(surface.locator('canvas')).toBeVisible()
  await expect(status).toHaveAttribute('data-ready', '1')
  await expect(status).toHaveAttribute('data-nodes', '4')

  // A canvas click on a real node goes through Vue events and v-model.
  const model = await nodeScreen(page, 'model')
  const box = (await surface.boundingBox())!
  await page.mouse.click(box.x + model.x, box.y + model.y)
  await expect(status).toHaveAttribute('data-clicked', 'model')
  await expect(status).toContainText('Selected: model')

  // Graph prop updates reuse the mounted engine.
  await page.getByRole('button', { name: 'Add audit service' }).click()
  await expect(status).toHaveAttribute('data-nodes', '5')
  await expect(status).toHaveAttribute('data-ready', '1')
  await expect(status).toHaveAttribute('data-destroyed', '0')

  // Theme changes recreate the engine and destroy the previous one.
  await page.getByRole('button', { name: 'Toggle theme' }).click()
  await expect(status).toHaveAttribute('data-ready', '2')
  await expect(status).toHaveAttribute('data-destroyed', '1')
  await expect(status).toHaveAttribute('data-nodes', '5')
  await expect(surface.locator('canvas')).toHaveCount(1)
  await expect(status).toContainText('Selected: model')

  // Resizing the host resizes the canvas through the engine observer.
  const wide = (await surface.locator('canvas').boundingBox())!.width
  await page.getByRole('button', { name: 'Narrow graph' }).click()
  await expect
    .poll(async () => (await surface.locator('canvas').boundingBox())!.width)
    .toBeLessThan(wide * 0.75)

  // Clicking empty canvas clears the selection.
  const narrowBox = (await surface.boundingBox())!
  await page.mouse.click(narrowBox.x + 8, narrowBox.y + 8)
  await expect(status).toContainText('Nothing selected.')

  // Unmount tears the engine down and leaves no canvas behind.
  await page.getByRole('button', { name: 'Unmount graph' }).click()
  await expect(status).toHaveAttribute('data-destroyed', '2')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(status).toHaveAttribute('data-nodes', '0')
  await page.getByRole('button', { name: 'Mount graph' }).click()
  await expect(status).toHaveAttribute('data-ready', '3')
  await expect(status).toHaveAttribute('data-nodes', '5')
  await expect(page.locator('canvas')).toHaveCount(1)
  expect(errors).toEqual([])
})
