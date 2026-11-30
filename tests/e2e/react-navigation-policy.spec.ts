import { expect, test } from '@playwright/test'

test('configures real wheel, Ctrl-wheel, middle-button pan and double-click input', async ({
  page
}) => {
  await page.goto('/react/callbacks/?navigation')
  const host = page.getByLabel('Keyboard callback graph', { exact: true })
  const surface = page.getByRole('img', {
    name: 'React callback graph example'
  })
  await expect(host).toHaveAttribute('data-zoom', /.+/)
  const zoom = async () =>
    Number(await host.getAttribute('data-navigation-zoom'))
  const initial = Number(await host.getAttribute('data-zoom'))
  const box = (await surface.boundingBox())!
  const point = { x: box.x + 40, y: box.y + 38 }
  await page.mouse.move(point.x, point.y)
  await page.mouse.wheel(0, -10)
  await expect.poll(zoom).toBeCloseTo(initial * Math.exp(0.04), 4)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -10)
  await page.keyboard.up('Control')
  const beforeDoubleClick = initial * Math.exp(0.18)
  await expect.poll(zoom).toBeCloseTo(beforeDoubleClick, 4)
  await page.mouse.dblclick(point.x, point.y)
  await expect.poll(zoom).toBeCloseTo(beforeDoubleClick * 2, 4)
  const paintedZoom = async () => Number(await host.getAttribute('data-zoom'))
  await expect.poll(paintedZoom).toBeCloseTo(beforeDoubleClick * 2, 4)
  await page.keyboard.down('Shift')
  await page.mouse.dblclick(point.x, point.y)
  await page.keyboard.up('Shift')
  await expect.poll(zoom).toBeCloseTo(beforeDoubleClick, 4)
  await expect.poll(paintedZoom).toBeCloseTo(beforeDoubleClick, 4)

  const center = Number(await host.getAttribute('data-center-x'))
  await page.mouse.move(point.x, point.y)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(point.x + 100, point.y)
  await page.mouse.up({ button: 'middle' })
  await expect
    .poll(
      async () =>
        (center - Number(await host.getAttribute('data-center-x'))) *
        beforeDoubleClick
    )
    .toBeCloseTo(100)
})
