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
  await expect.poll(snapshot).not.toBe(selected)
  // A partially used link retains capacity on both sides of the centered fill
  // along the entire route. A source-to-target prefix would fail one sample.
  const channels = () =>
    canvas.evaluate((element, midpoint) => {
      const canvas = element as HTMLCanvasElement
      const rect = canvas.getBoundingClientRect()
      const dpr = canvas.width / rect.width
      const context = canvas.getContext('2d')!
      return [-34, 34].map((offset) =>
        [-4, 0, 4].map((dy) => {
          const x = Math.round((midpoint.x - rect.left + offset) * dpr)
          // Canvas pixel centers are at n + 0.5. Sample the containing row.
          const y = Math.floor((midpoint.y - rect.top + dy) * dpr)
          return [...context.getImageData(x, y, 1, 1).data].slice(0, 3)
        })
      )
    }, wan)
  // The colors blend for a moment after a change.
  await expect.poll(channels).toEqual(
    Array.from({ length: 2 }, () => [
      [226, 232, 240],
      [8, 117, 146],
      [226, 232, 240]
    ])
  )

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
  // The hover colors fade out, so wait for two equal pictures.
  let backingImage = ''
  await expect(async () => {
    const last = backingImage
    backingImage = await snapshot()
    expect(backingImage === last).toBe(true)
  }).toPass({ intervals: [200] })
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
        if (pixels[i] === 8 && pixels[i + 1] === 117 && pixels[i + 2] === 146)
          return true
      }
      return false
    }, exported)
  ).toBe(true)
  expect(errors).toEqual([])
})

test('retains link and camera state across dark mode, with touch and keyboard Fit', async ({
  browser,
  baseURL
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    colorScheme: 'light',
    reducedMotion: 'reduce'
  })
  try {
    await page.goto('/vanilla/waterpipe/')
    const canvas = page.locator('#graph canvas')
    const link = page.getByRole('combobox', { name: 'Link', exact: true })
    const badge = page.locator('.badges [data-edge="primary"]')
    const zoomIn = page.getByRole('button', { name: 'Zoom in' })
    const zoomOut = page.getByRole('button', { name: 'Zoom out' })
    const fit = page.getByRole('button', { name: 'Fit graph' })
    const center = async () => (await badge.boundingBox())!.x
    for (const control of [zoomIn, zoomOut, fit]) {
      const box = (await control.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.width).toBeGreaterThanOrEqual(44)
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320)

    await expect(badge).toHaveText('72%')
    const overview = await center()
    await zoomIn.tap()
    await expect.poll(center).toBeGreaterThan(overview + 10)
    await zoomOut.focus()
    await page.keyboard.press('Space')
    await expect.poll(center).toBeCloseTo(overview, 1)
    await zoomIn.tap()
    await expect.poll(center).toBeGreaterThan(overview + 10)
    await fit.focus()
    await page.keyboard.press('Enter')
    await expect.poll(center).toBeCloseTo(overview, 1)
    await link.selectOption('wan')
    await page
      .getByRole('slider', { name: 'Utilization', exact: true })
      .fill('55')

    const colors = () =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const context = element.getContext('2d')!
        const pixels = context.getImageData(
          0,
          0,
          element.width,
          element.height
        ).data
        const rgb = (i: number) => [...pixels.slice(i, i + 3)].join(',')
        const expected = ['8,117,146', '226,232,240', '90,213,235', '40,61,82']
        const sampled = new Set<string>()
        for (let i = 0; i < pixels.length; i += 4) {
          const key = rgb(i)
          if (expected.includes(key)) sampled.add(key)
        }
        return { background: rgb(0), pipe: [...sampled].sort() }
      })
    await expect.poll(colors).toEqual({
      background: '248,250,252',
      pipe: ['226,232,240', '8,117,146']
    })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'dark'
    )
    await expect.poll(colors).toEqual({
      background: '17,27,40',
      pipe: ['40,61,82', '90,213,235']
    })
    await expect(link).toHaveValue('wan')
    await expect(page.locator('.badges [data-edge="wan"]')).toHaveText('55%')
    expect(await center()).toBeCloseTo(overview, 1)
    const details = page.getByRole('button', {
      name: 'Link details',
      exact: true
    })
    await details.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toContainText('55%')
    await page.keyboard.press('Escape')
    await expect(details).toBeFocused()
  } finally {
    await page.close()
  }
})
