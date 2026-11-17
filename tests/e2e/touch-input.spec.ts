import { expect, test } from '@playwright/test'

test.use({ hasTouch: true })

for (const example of ['vanilla', 'react'] as const)
  test(`${example} uses shared anchored two-touch pinch without ghost clicks`, async ({
    page,
    context
  }) => {
    await page.goto(
      example === 'vanilla' ? '/vanilla/interaction/' : '/react/callbacks/'
    )
    const host = page.locator(
      example === 'vanilla'
        ? '#graph'
        : '[aria-label="Keyboard callback graph"]'
    )
    const canvas = host.locator('canvas[data-graphora-renderer="canvas-2d"]')
    await expect(canvas).toBeVisible()
    await expect(host).toHaveAttribute('data-zoom', /.+/)
    const zoom = Number(await host.getAttribute('data-zoom')),
      version = await host.getAttribute('data-source-version')
    const box = (await canvas.boundingBox())!,
      x = box.x + box.width / 2,
      y = box.y + box.height / 2
    const session = await context.newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: x - 50, y, id: 1 },
        { x: x + 50, y, id: 2 }
      ]
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: x - 80, y, id: 1 },
        { x: x + 80, y, id: 2 }
      ]
    })
    await expect
      .poll(async () => Number(await host.getAttribute('data-zoom')))
      .toBeGreaterThan(zoom * 1.3)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: []
    })
    await expect(host).toHaveAttribute('data-source-version', version!)
    await expect(page.locator('#status')).not.toHaveText(/Selected/)
    await session.detach()
  })

test('touch long press suppresses tap and app form controls retain their input', async ({
  page,
  context
}) => {
  await page.goto('/vanilla/interaction/')
  const host = page.locator('#graph'),
    canvas = host.locator('canvas[data-graphora-renderer="canvas-2d"]')
  await expect(host).toHaveAttribute('data-ready', 'true')
  const box = (await canvas.boundingBox())!,
    x = box.x + 25,
    y = box.y + 25
  const session = await context.newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, id: 1 }]
  })
  await expect(host).toHaveAttribute('data-long-press', /.+/)
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: []
  })
  await expect(page.locator('#status')).toHaveText(/Long press/)
  await host.evaluate((element) => {
    const field = document.createElement('input')
    field.setAttribute('aria-label', 'Application form')
    field.style.cssText =
      'position:absolute;top:0;left:0;width:150px;z-index:20'
    element.append(field)
  })
  const zoom = await host.getAttribute('data-zoom')
  const field = page.getByRole('textbox', { name: 'Application form' })
  await field.fill('app-owned')
  await field.hover()
  await page.mouse.wheel(0, 150)
  await expect(host).toHaveAttribute('data-zoom', zoom!)
  await expect(field).toHaveValue('app-owned')
  await session.detach()
})
