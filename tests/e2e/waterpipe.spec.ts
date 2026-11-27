import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('Waterpipe updates, follows the graph, picks the pipe and exports Canvas fill', async ({
  page
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/waterpipe/')
  const badge = (id: string) => page.locator(`.badges [data-edge="${id}"]`)
  const canvas = page.locator('#graph canvas')
  const select = page.getByRole('combobox', { name: 'Link', exact: true })
  const snapshot = () =>
    canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())
  const center = async (id: string) => {
    const box = (await badge(id).boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y + dy, { steps: 8 })
    await page.mouse.up()
  }

  await expect(badge('wan')).toHaveText('0%')
  await expect(badge('primary')).toHaveText('72%')
  await expect(badge('secondary')).toHaveText('100%')
  await expect(badge('loopback')).toHaveText('40%')
  await page.screenshot({ path: testInfo.outputPath('waterpipe.png') })

  const wan = await center('wan')
  // The badge passes pointer input through to the pipe underneath it.
  await page.mouse.click(wan.x, wan.y + 7)
  await expect(select).toHaveValue('wan')
  const selected = await snapshot()
  await page.getByRole('slider').fill('55')
  await expect(badge('wan')).toHaveText('55%')
  expect(await snapshot()).not.toBe(selected)

  const initial = await center('primary')
  const graph = (await canvas.boundingBox())!
  await drag(graph.x + 45, graph.y + 42, 35, 25)
  const panned = await center('primary')
  expect(panned.x - initial.x).toBeCloseTo(35, 0)
  expect(panned.y - initial.y).toBeCloseTo(25, 0)

  await page.mouse.move(panned.x - 120, panned.y - 30)
  await page.mouse.wheel(0, -220)
  await expect
    .poll(async () => Math.abs((await center('primary')).x - panned.x))
    .toBeGreaterThan(8)

  const beforeDrag = await center('primary')
  const core = { x: (await center('loopback')).x, y: (await center('wan')).y }
  await drag(core.x, core.y, -20, -55)
  await expect
    .poll(async () => beforeDrag.y - (await center('primary')).y)
    .toBeGreaterThan(15)

  const exportButton = page.getByRole('button', { name: 'Export PNG' })
  await exportButton.hover()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
  )
  const backingImage = await snapshot()
  const downloadEvent = page.waitForEvent('download')
  await exportButton.click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('waterpipe.png')
  const png = await readFile((await download.path())!)
  const exported = `data:image/png;base64,${png.toString('base64')}`
  expect(
    exported === backingImage,
    'PNG matches the Canvas without the DOM badges'
  ).toBe(true)
  expect(
    await page.evaluate(async (dataUrl) => {
      const image = new Image()
      image.src = dataUrl
      await image.decode()
      const output = document.createElement('canvas')
      output.width = image.width
      output.height = image.height
      const context = output.getContext('2d')!
      context.drawImage(image, 0, 0)
      const pixels = context.getImageData(0, 0, image.width, image.height).data
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 8 && pixels[i + 1] === 145 && pixels[i + 2] === 178)
          return true
      }
      return false
    }, exported)
  ).toBe(true)
  expect(errors).toEqual([])
})
