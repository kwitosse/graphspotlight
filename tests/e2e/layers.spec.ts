import { expect, test, type Page } from '@playwright/test'

async function state(page: Page) {
  return page.evaluate(() => window.__GRAPHORA_LAYERS__!)
}
async function paint(page: Page, target: 'band' | 'marker') {
  return page.evaluate((target) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#graph canvas')!
    const point =
      target === 'band' ? window.__GRAPHORA_LAYERS__!.band : { x: 20, y: 20 }
    const ratio = canvas.width / canvas.clientWidth
    return [
      ...canvas
        .getContext('2d')!
        .getImageData(
          Math.round(point.x * ratio),
          Math.round(point.y * ratio),
          1,
          1
        ).data
    ]
  }, target)
}
async function aligned(page: Page) {
  const delta = await page.evaluate(() => {
    const current = window.__GRAPHORA_LAYERS__!
    const graph = document.querySelector('#graph')!.getBoundingClientRect()
    const label = document
      .querySelector('[data-graphora-layer="annotation"] label')!
      .getBoundingClientRect()
    return Math.max(
      Math.abs(label.x - graph.x - current.annotation.x),
      Math.abs(label.y - graph.y - current.annotation.y)
    )
  })
  expect(delta).toBeLessThan(2)
}

test('world and screen layers align after camera/resize and preserve input and export ownership', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/layers/')
  await expect(page.getByLabel('Annotation text')).toBeVisible()
  await aligned(page)
  await expect.poll(() => paint(page, 'band')).toEqual([196, 181, 253, 255])
  await expect.poll(() => paint(page, 'marker')).toEqual([34, 197, 94, 255])
  const graph = (await page.locator('#graph').boundingBox())!
  let current = await state(page)
  await page.mouse.click(graph.x + current.node.x, graph.y + current.node.y)
  await expect(page.locator('#selection')).toHaveText('Selected a')
  const input = page.getByLabel('Annotation text')
  await input.fill('Owned by HTML')
  await input.hover()
  await page.mouse.wheel(0, 200)
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  )
  expect((await state(page)).zoom).toBe(current.zoom)
  await expect(page.locator('#selection')).toHaveText('Selected a')
  await expect(input).toHaveValue('Owned by HTML')
  await page.click('#zoom')
  await expect.poll(async () => (await state(page)).zoom).toBe(1.5)
  await aligned(page)
  await expect.poll(() => paint(page, 'band')).toEqual([196, 181, 253, 255])
  await expect.poll(() => paint(page, 'marker')).toEqual([34, 197, 94, 255])
  current = await state(page)
  await page.setViewportSize({ width: 850, height: 800 })
  await expect
    .poll(async () => (await state(page)).annotation.x)
    .toBeLessThan(current.annotation.x)
  await aligned(page)
  await page.click('#export')
  await expect(page.locator('#download')).toHaveAttribute(
    'data-omitted',
    'annotation'
  )
  expect(await page.locator('#download').getAttribute('href')).toBe(
    await page
      .locator('canvas')
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  )
  current = await state(page)
  await page.click('#toggle')
  await expect(page.locator('[data-graphora-layer]')).toHaveCount(0)
  await expect.poll(async () => (await paint(page, 'band'))[0]).toBe(248)
  expect(
    await page.locator('#graph').evaluate((host) => host.style.position)
  ).toBe('')
  await page.click('#toggle')
  await expect(page.locator('[data-graphora-layer]')).toHaveCount(1)
  expect((await state(page)).mounts).toBe(current.mounts + 1)
  expect(errors).toEqual([])
})

test('repeated remounts release resources and keyboard users can restart after destroy', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/layers/')
  await expect(page.getByLabel('Annotation text')).toBeVisible()
  const restart = page.getByRole('link', { name: 'Restart this example' })
  await expect(restart).toBeHidden()
  for (let index = 0; index < 5; index++) {
    await page.click('#remount')
    await expect.poll(async () => (await state(page)).mounts).toBe(index + 2)
    await expect(page.locator('[data-graphora-layer]')).toHaveCount(1)
    await expect(page.locator('#graph canvas')).toHaveCount(1)
    await page.evaluate(() =>
      window.dispatchEvent(new Event('graphora-layer-pulse'))
    )
    expect((await state(page)).pulses).toBe(index + 1)
    expect((await state(page)).cleanups).toBe(index + 1)
  }
  await page.getByRole('button', { name: 'Destroy engine' }).focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('button', { name: 'Recreate renderer' })
  ).toBeDisabled()
  await expect(page.locator('#controls-help')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Recreate renderer' })
  ).toHaveAccessibleDescription(
    'Controls are unavailable: the engine has been destroyed. Reload this example to start again.'
  )
  await expect(
    page.locator('[data-graphora-layer], #graph canvas')
  ).toHaveCount(0)
  await page.evaluate(() =>
    window.dispatchEvent(new Event('graphora-layer-pulse'))
  )
  expect(await state(page)).toMatchObject({
    mounts: 6,
    cleanups: 6,
    pulses: 5,
    disposed: true
  })
  expect(
    await page.locator('#graph').evaluate((host) => host.style.position)
  ).toBe('')

  await expect(restart).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/vanilla\/layers\/index\.html$/)
  await expect(restart).toBeHidden()
  await expect(page.getByLabel('Annotation text')).toHaveValue('Team platform')
  await expect(
    page.getByRole('button', { name: 'Recreate renderer' })
  ).toBeEnabled()
  await expect.poll(() => paint(page, 'band')).toEqual([196, 181, 253, 255])
  expect(await state(page)).toMatchObject({
    mounts: 1,
    cleanups: 0,
    pulses: 0,
    disposed: false
  })
  expect(errors).toEqual([])
})
