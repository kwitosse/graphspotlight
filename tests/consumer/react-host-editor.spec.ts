import { expect, test, type Page } from '@playwright/test'

async function connect(page: Page, release = true) {
  const surface = page.getByRole('img', { name: 'Connection editor' })
  const host = page.locator('.graph')
  await expect(host).toHaveAttribute('data-ports', /"nodeId":"target"/)
  const ports = JSON.parse((await host.getAttribute('data-ports'))!) as {
    nodeId: string
    point: { x: number; y: number }
  }[]
  const source = ports.find(({ nodeId }) => nodeId === 'source')!.point
  const target = ports.find(({ nodeId }) => nodeId === 'target')!.point
  const box = (await surface.boundingBox())!
  await surface.focus()
  await page.mouse.move(box.x + source.x, box.y + source.y)
  await page.mouse.down()
  await page.mouse.move(box.x + target.x, box.y + target.y, { steps: 8 })
  if (release) await page.mouse.up()
}

test('host acceptance owns mutation and a duplicate is rejected', async ({
  page
}) => {
  await page.goto('/')
  await connect(page)
  const status = page.getByRole('status').first()
  const edges = page.getByLabel('SDK edges')
  const apply = page.getByRole('button', { name: 'Apply proposal' })
  await expect(status).toHaveText('Connection proposed.')
  await expect(edges).toHaveText('0')
  await apply.click()
  await expect(status).toHaveText('Applied to the controlled graph.')
  await expect(edges).toHaveText('1')
  await connect(page)
  await expect(status).toContainText('already exists')
  await expect(apply).toBeDisabled()
  await expect(edges).toHaveText('1')
})

test('Escape and graph replacement reject stale work', async ({ page }) => {
  await page.goto('/')
  const status = page.getByRole('status').first()
  const apply = page.getByRole('button', { name: 'Apply proposal' })
  const replace = page.getByRole('button', { name: 'Replace graph' })
  await connect(page, false)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(status).toContainText('escape')
  await expect(apply).toBeDisabled()

  await connect(page, false)
  await replace.evaluate((button) => button.click())
  await page.mouse.up()
  await expect(status).toContainText('graph changed during the edit')
  await expect(apply).toBeDisabled()

  await connect(page)
  await expect(apply).toBeEnabled()
  await replace.click()
  await apply.click()
  await expect(status).toContainText('Propose the connection again')
  await expect(page.getByLabel('SDK edges')).toHaveText('0')
})

test('the SDK commit path still writes the edge', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Commit edits directly to the SDK store').check()
  await connect(page)
  await expect(page.getByRole('status').first()).toHaveText(
    'Committed to the SDK store.'
  )
  await expect(page.getByLabel('SDK edges')).toHaveText('1')
  await expect(
    page.getByRole('button', { name: 'Apply proposal' })
  ).toBeDisabled()
})
