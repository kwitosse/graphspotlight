import { expect, test } from '@playwright/test'

for (const terminal of [
  'completed',
  'graph-updated',
  'escape',
  'lost-pointer-capture',
  'disposed'
] as const) {
  test(`React reports ${terminal} after a real mouse drag`, async ({
    page
  }) => {
    await page.goto('/react/callbacks/')
    const host = page.getByLabel('Keyboard callback graph', { exact: true })
    const surface = page.getByRole('img', {
      name: 'React callback graph example'
    })
    const status = page.getByLabel('Drag lifecycle', { exact: true })
    await expect(host).toHaveAttribute('data-positions', /.+/)
    const nodes = JSON.parse((await host.getAttribute('data-positions'))!) as {
      id: string
      screen: { x: number; y: number }
    }[]
    const plan = nodes.find(({ id }) => id === 'plan')!
    const box = (await surface.boundingBox())!
    const point = { x: box.x + plan.screen.x, y: box.y + plan.screen.y }

    if (terminal === 'lost-pointer-capture') {
      await surface.evaluate((element) => {
        element.addEventListener(
          'gotpointercapture',
          (event) => {
            element.dataset.pointerId = String(
              (event as PointerEvent).pointerId
            )
          },
          { once: true }
        )
      })
    }
    // Keep Plan unselected before the drag so the single-node path is exercised.
    await surface.focus()
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
    await page.mouse.move(point.x - 30, point.y + 16)
    await expect(status).toHaveText('started')

    if (terminal === 'graph-updated')
      await page
        .getByRole('button', { name: 'Replace graph data' })
        .evaluate((button) => button.click())
    if (terminal === 'escape') await page.keyboard.press('Escape')
    if (terminal === 'lost-pointer-capture') {
      await surface.evaluate((element) => {
        element.releasePointerCapture(Number(element.dataset.pointerId))
      })
      await page.mouse.move(point.x - 35, point.y + 20)
    }
    if (terminal === 'disposed')
      await page
        .getByRole('button', { name: 'Unmount graph' })
        .evaluate((button) => button.click())
    if (terminal !== 'completed') await expect(status).toHaveText(terminal)
    await page.mouse.up()
    await expect(status).toHaveText(terminal)
  })
}

test('preserve mode keeps capture and pans the full 200 CSS pixels through a graph refresh', async ({
  page
}) => {
  await page.goto('/react/callbacks/?preserve')
  const host = page.getByLabel('Keyboard callback graph', { exact: true })
  const surface = page.getByRole('img', {
    name: 'React callback graph example'
  })
  await expect(host).toHaveAttribute('data-center-x', /.+/)
  const box = (await surface.boundingBox())!
  const zoom = Number(await host.getAttribute('data-zoom'))
  const start = Number(await host.getAttribute('data-center-x'))
  await page.mouse.move(box.x + 32, box.y + 24)
  await page.mouse.down()
  await page.mouse.move(box.x + 112, box.y + 24)
  await expect
    .poll(
      async () =>
        (start - Number(await host.getAttribute('data-center-x'))) * zoom
    )
    .toBeCloseTo(80)
  await page
    .getByRole('button', { name: 'Replace graph data' })
    .evaluate((button) => button.click())
  await page.mouse.move(box.x + 232, box.y + 24)
  await page.mouse.up()
  await expect
    .poll(
      async () =>
        (start - Number(await host.getAttribute('data-center-x'))) * zoom
    )
    .toBeCloseTo(200)
})
