import { expect, test, type Page, type Route } from '@playwright/test'
import { createServer } from 'node:http'

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#22c55e"/></svg>'
async function pixel(page: Page) {
  return page.locator('#graph canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const ratio = canvas.width / canvas.clientWidth
    return [
      ...canvas
        .getContext('2d')!
        .getImageData(
          (canvas.clientWidth / 2 - 73) * ratio,
          (canvas.clientHeight / 2 + 18) * ratio,
          1,
          1
        ).data
    ]
  })
}
async function exported(page: Page) {
  await page.getByRole('button', { name: 'Export bitmap' }).click()
  return page.locator('#download').getAttribute('href')
}

test('managed image readiness invalidates real Canvas painting and remains exportable', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let pending: Route | undefined
  await page.route('**/managed-icon.svg', (route) => {
    pending = route
  })
  await page.goto('/vanilla/node-shapes/')
  await page.getByRole('button', { name: 'Load image', exact: true }).click()
  await expect(page.locator('#image-status')).toHaveText('loading')
  await expect.poll(() => pixel(page)).toEqual([100, 116, 139, 255])
  await expect.poll(() => Boolean(pending)).toBe(true)
  await pending!.fulfill({ contentType: 'image/svg+xml', body: svg })
  await expect(page.locator('#image-status')).toHaveText('ready')
  await expect.poll(() => pixel(page)).toEqual([34, 197, 94, 255])
  const box = (await page.locator('#graph canvas').boundingBox())!
  await page.mouse.click(
    box.x + box.width / 2 - 73,
    box.y + box.height / 2 + 18
  )
  await expect(page.locator('#picked')).toHaveText('Node: square')
  expect(await exported(page)).toBe(
    await page
      .locator('#graph canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  )
  expect(errors).toEqual([])
})

test('load errors retry explicitly; pending cancellation cannot repaint late ready content', async ({
  page
}) => {
  let attempts = 0
  await page.route('**/managed-icon.svg', (route) =>
    ++attempts === 1
      ? route.fulfill({ status: 404, body: 'not found' })
      : route.fulfill({ contentType: 'image/svg+xml', body: svg })
  )
  await page.goto('/vanilla/node-shapes/')
  await page.getByRole('button', { name: 'Load image', exact: true }).click()
  await expect(page.locator('#image-status')).toHaveText('error')
  await expect.poll(() => pixel(page)).toEqual([190, 18, 60, 255])
  expect(await exported(page)).toContain('data:image/png')
  await page.getByRole('button', { name: 'Retry image' }).click()
  await expect(page.locator('#image-status')).toHaveText('ready')
  await expect.poll(() => pixel(page)).toEqual([34, 197, 94, 255])
  let slow: Route | undefined
  await page.route('**/slow-icon.svg', (route) => {
    slow = route
  })
  await page.getByLabel('Image URL').fill('./slow-icon.svg')
  await page.getByRole('button', { name: 'Load image', exact: true }).click()
  await expect.poll(() => Boolean(slow)).toBe(true)
  await page.getByRole('button', { name: 'Cancel image' }).click()
  await expect(page.locator('#image-status')).toHaveText('cancelled')
  await slow!.fulfill({ contentType: 'image/svg+xml', body: svg })
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  )
  await expect(page.locator('#image-status')).toHaveText('cancelled')
  await expect.poll(() => pixel(page)).toEqual([190, 18, 60, 255])
})

test('CORS-denied images use explicit error fallback without tainting bitmap exports', async ({
  page
}) => {
  // Request interception can bypass CORS checks. Exercise a real second origin.
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'image/svg+xml')
    response.end(svg)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('Expected TCP server address.')
    await page.goto('/vanilla/node-shapes/')
    await page
      .getByLabel('Image URL')
      .fill(`http://127.0.0.1:${address.port}/service.svg`)
    await page.getByRole('button', { name: 'Load image', exact: true }).click()
    await expect(page.locator('#image-status')).toHaveText('error')
    await expect.poll(() => pixel(page)).toEqual([190, 18, 60, 255])
    expect(await exported(page)).toContain('data:image/png')
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
      // HTTPS pages can be denied access to loopback before sending HTTP, while
      // Chromium leaves a speculative connection open. Own and close that socket
      // too, so cleanup cannot outlive an otherwise successful CORS assertion.
      server.closeAllConnections()
    })
  }
})
