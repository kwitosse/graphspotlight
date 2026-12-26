import { expect, test, type Page } from '@playwright/test'

async function turn(page: Page) {
  const box = (await page.locator('.surface').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 120, y + 10, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(400)
}

for (const [id, choice] of [
  ['building-floors--stack-floors', 'First'],
  ['molecule-3d--turn-molecule', 'Caffeine']
] as const)
  test(`${id}: the view turns and ${choice} changes the picture`, async ({
    page
  }) => {
    await page.goto(`/storybook/iframe.html?id=${id}&viewMode=story`)
    const surface = page.locator('.surface')
    await expect(surface.locator('canvas').first()).toBeVisible()
    await page.waitForTimeout(800)
    const start = await surface.screenshot()
    await turn(page)
    const turned = await surface.screenshot()
    expect(turned).not.toEqual(start)
    await page.getByLabel(choice, { exact: true }).check()
    await page.waitForTimeout(600)
    expect(await surface.screenshot()).not.toEqual(turned)
  })

test('network in 3D: opens on what depends on Leaf C', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=scale-demos--vanilla-spatial&viewMode=story'
  )
  const frame = page.frameLocator('iframe.catalog-frame')
  await expect(frame.locator('#status')).toContainText('If Leaf C fails')
  await expect(frame.locator('button:visible')).toHaveCount(0)
  await frame.getByLabel('2D diagram').check()
  await expect(frame.locator('#status')).toContainText('App 2')
})

test(
  'network on a map: two controls, grouped offices, plain diagram',
  { tag: '@webgl' },
  async ({ page }) => {
    await page.goto(
      '/storybook/iframe.html?id=explore-demos--vanilla-geographic-infrastructure&viewMode=story'
    )
    const frame = page.frameLocator('iframe.catalog-frame')
    await expect(frame.getByLabel('Group nearby locations')).toBeChecked()
    await expect(frame.locator('#search')).toBeHidden()
    await frame.getByRole('button', { name: 'Show topology' }).click()
    await expect(frame.getByRole('button', { name: 'Show map' })).toBeVisible()
  }
)
