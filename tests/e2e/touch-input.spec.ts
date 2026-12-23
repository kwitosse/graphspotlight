import { expect, test } from '@playwright/test'

test.use({ hasTouch: true })

for (const example of ['vanilla', 'react'] as const)
  test(`${example} uses shared anchored two-touch pinch without ghost clicks`, async ({
    page,
    context
  }) => {
    test.skip(
      test.info().project.name !== 'chromium',
      'Needs the Chromium DevTools protocol.'
    )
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
  test.skip(
    test.info().project.name !== 'chromium',
    'Needs the Chromium DevTools protocol.'
  )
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

test('Vanilla can return touch to the page and take it back without remounting', async ({
  page,
  context
}) => {
  test.skip(
    test.info().project.name !== 'chromium',
    'Needs the Chromium DevTools protocol.'
  )
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/vanilla/interaction/')
  await page.evaluate(() => {
    document.body.style.minHeight = '200vh'
  })
  const host = page.locator('#graph')
  const canvas = host.locator('canvas[data-graphora-renderer="canvas-2d"]')
  const scrollPage = page.getByRole('checkbox', {
    name: 'Scroll the page with touch'
  })
  await expect(host).toHaveAttribute('data-ready', 'true')
  await expect(host).toHaveCSS('touch-action', 'none')
  const center = await host.getAttribute('data-center-y')
  const session = await context.newCDPSession(page)
  const swipe = async () => {
    const box = (await canvas.boundingBox())!
    const x = box.x + 15
    const y = box.y + 165
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id: 1 }]
    })
    for (let step = 1; step <= 8; step++)
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - step * 15, id: 1 }]
      })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: []
    })
  }
  try {
    await scrollPage.check()
    await expect(host).toHaveCSS('touch-action', 'auto')
    await swipe()
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(16)
    await expect(host).toHaveAttribute('data-center-y', center!)

    await scrollPage.uncheck()
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(host).toHaveCSS('touch-action', 'none')
    await swipe()
    await expect(host).not.toHaveAttribute('data-center-y', center!)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)

    await host.evaluate((element) => {
      element.style.setProperty('touch-action', 'pan-y', 'important')
      window.dispatchEvent(new PageTransitionEvent('pagehide'))
    })
    await expect(canvas).toHaveCount(0)
    await expect(host).toHaveCSS('touch-action', 'pan-y')
    expect(
      await host.evaluate((element) =>
        element.style.getPropertyPriority('touch-action')
      )
    ).toBe('important')
  } finally {
    await session.detach()
  }
})
