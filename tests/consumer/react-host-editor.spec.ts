import { expect, test, type Page } from '@playwright/test'

const graphSurface = (page: Page) =>
  page.getByRole('group', { name: 'Connection editor' })

async function portPoints(page: Page) {
  const host = page.locator('.graph')
  await expect(host).toHaveAttribute('data-ports', /"nodeId":"target"/)
  const ports = JSON.parse((await host.getAttribute('data-ports'))!) as {
    nodeId: string
    point: { x: number; y: number }
  }[]
  return {
    source: ports.find(({ nodeId }) => nodeId === 'source')!.point,
    target: ports.find(({ nodeId }) => nodeId === 'target')!.point
  }
}

async function connect(page: Page, release = true) {
  const surface = graphSurface(page)
  const { source, target } = await portPoints(page)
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
  const box = (await graphSurface(page).boundingBox())!
  const { source, target } = await portPoints(page)
  expect(source.x).toBeCloseTo(box.width / 2 - 95)
  expect(target.x).toBeCloseTo(box.width / 2 + 95)
  expect(source.y).toBeCloseTo(box.height / 2)

  // The body outside the center hit zone still belongs to node drag.
  await page.mouse.move(box.x + source.x, box.y + source.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + source.x, box.y + source.y + 60, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () => (await portPoints(page)).source.y)
    .toBeGreaterThan(source.y + 30)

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

test('pointer cancellation and graph unmount end a centered port gesture', async ({
  page
}) => {
  await page.goto('/')
  const surface = graphSurface(page)
  const status = page.getByRole('status').first()
  const apply = page.getByRole('button', { name: 'Apply proposal' })
  await surface.evaluate((element) => {
    element.ownerDocument.addEventListener(
      'pointerdown',
      (event) => {
        element.dataset.testPointer = String(event.pointerId)
      },
      { capture: true, once: true }
    )
  })
  await connect(page, false)
  await surface.evaluate((element) => {
    element.dispatchEvent(
      new PointerEvent('pointercancel', {
        bubbles: true,
        pointerId: Number(element.dataset.testPointer)
      })
    )
  })
  await page.mouse.up()
  await expect(status).toContainText('pointer-cancel')
  await expect(apply).toBeDisabled()

  await connect(page, false)
  await page
    .getByLabel('Commit edits directly to the SDK store')
    .evaluate((input) => input.click())
  await page.mouse.up()
  await expect(status).toContainText('disabled')
  await expect(apply).toBeDisabled()
  await expect(page.getByLabel('SDK edges')).toHaveText('0')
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

test('moves the connection camera at the edge and stops after Escape', async ({
  page
}) => {
  await page.goto('/?autopan')
  const surface = page.getByRole('group', { name: 'Connection editor' })
  await expect(surface.locator('canvas')).toBeVisible()
  const host = page.locator('[data-ports]')
  const out = async () =>
    (
      JSON.parse((await host.getAttribute('data-ports'))!) as {
        portId: string
        point: { x: number; y: number }
      }[]
    ).find(({ portId }) => portId === 'out')!.point
  const start = await out()
  const box = (await surface.boundingBox())!
  await page.mouse.move(box.x + start.x, box.y + start.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2)
  await expect.poll(async () => (await out()).x).toBeLessThan(start.x - 50)
  await page.keyboard.press('Escape')
  const stopped = await out()
  await page.waitForTimeout(100)
  expect((await out()).x).toBeCloseTo(stopped.x, 0)
  await page.mouse.up()
})
