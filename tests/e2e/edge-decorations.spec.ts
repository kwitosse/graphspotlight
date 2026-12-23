import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

test.use({ deviceScaleFactor: 2 })

function sampleDashedCanvas(canvas: Locator) {
  return canvas.evaluate((element) => {
    const surface = element as HTMLCanvasElement
    const paths = JSON.parse(surface.dataset.edgeProbe!) as {
      source: { x: number; y: number }
      target: { x: number; y: number }
      dash: number[]
      offset: number
    }[]
    const first = paths[0]
    const { width, height } = surface.getBoundingClientRect()
    const ratio = surface.width / width
    const deviceScaleFactor = window.devicePixelRatio
    const context = surface.getContext('2d')!
    const pixel = (x: number) =>
      [
        ...context.getImageData(
          Math.round(x * ratio),
          Math.round(first.source.y * ratio),
          1,
          1
        ).data
      ].slice(0, 3)
    // Sample a short column through the stroke so the DPR-dependent
    // antialiasing of one boundary pixel cannot decide the result.
    const darkestNearCenter = (x: number) => {
      const pixels = context.getImageData(
        Math.floor(x * deviceScaleFactor),
        Math.floor(first.source.y * deviceScaleFactor) - 1,
        1,
        3
      ).data
      return Math.min(
        pixels[0] + pixels[1] + pixels[2],
        pixels[4] + pixels[5] + pixels[6],
        pixels[8] + pixels[9] + pixels[10]
      )
    }
    return {
      count: paths.length,
      dash: first.dash,
      offset: first.offset,
      radius: JSON.parse(surface.dataset.markerProbe!),
      ratio,
      gap: pixel(first.source.x + 22),
      painted: pixel(first.source.x + 36),
      deviceScaleFactor,
      backingSize: [surface.width, surface.height],
      cssSize: [width, height],
      gapTone: darkestNearCenter(first.source.x + 22),
      paintedTone: darkestNearCenter(first.source.x + 36),
      point: { x: first.source.x + 22, y: first.source.y }
    }
  })
}

async function inspectDashedRelationships(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const state = new WeakMap<
      CanvasRenderingContext2D,
      { source?: { x: number; y: number }; target?: { x: number; y: number } }
    >()
    const proto = CanvasRenderingContext2D.prototype
    const begin = proto.beginPath,
      move = proto.moveTo,
      line = proto.lineTo,
      stroke = proto.stroke,
      clear = proto.clearRect,
      arc = proto.arc
    proto.beginPath = function () {
      state.set(this, {})
      return begin.call(this)
    }
    proto.moveTo = function (x, y) {
      const current = state.get(this) ?? {}
      current.source ??= { x, y }
      state.set(this, current)
      return move.call(this, x, y)
    }
    proto.lineTo = function (x, y) {
      const current = state.get(this) ?? {}
      current.target = { x, y }
      state.set(this, current)
      return line.call(this, x, y)
    }
    proto.clearRect = function (x, y, w, h) {
      this.canvas.dataset.edgeProbe = '[]'
      this.canvas.dataset.markerProbe = '[]'
      return clear.call(this, x, y, w, h)
    }
    proto.stroke = function () {
      const path = state.get(this),
        dash = this.getLineDash()
      if (dash.length && path?.source && path.target) {
        const values = JSON.parse(
          this.canvas.dataset.edgeProbe ?? '[]'
        ) as unknown[]
        values.push({ ...path, dash, offset: this.lineDashOffset })
        this.canvas.dataset.edgeProbe = JSON.stringify(values)
      }
      return stroke.call(this)
    }
    proto.arc = function (x, y, radius, start, end, counterclockwise) {
      if (radius === 6) {
        const values = JSON.parse(
          this.canvas.dataset.markerProbe ?? '[]'
        ) as number[]
        values.push(radius)
        this.canvas.dataset.markerProbe = JSON.stringify(values)
      }
      return arc.call(this, x, y, radius, start, end, counterclockwise)
    }
  })
  await page.goto('/vanilla/image-export/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-ready', 'true')
  const styleStatus = page.locator('#edge-style-status')
  const version = await styleStatus.getAttribute('data-source-version')
  await page
    .getByRole('button', { name: 'Dashed relationships + markers' })
    .click()
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await graph.locator('canvas').getAttribute('data-edge-probe')) ??
            '[]'
        ).length
    )
    .toBe(4)
  await graph.scrollIntoViewIfNeeded()
  const canvas = graph.locator('canvas')
  const result = await sampleDashedCanvas(canvas)
  expect(result.count).toBe(4)
  expect(result.dash).toEqual([18, 14])
  expect(result.offset).toBe(3)
  expect(result.radius).toEqual([6, 6, 6, 6])
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + result.point.x, box.y + result.point.y)
  await expect(styleStatus).toHaveAttribute('data-edge-id', 'ingest-normalize')
  await expect(styleStatus).toHaveAttribute('data-source-version', version!)
  return { result, errors, version }
}

for (const deviceScaleFactor of [1, 1.25, 1.5]) {
  test.describe(`DPR ${deviceScaleFactor}`, () => {
    // An odd graph width exercises rounding of the fractional backing size.
    test.use({ deviceScaleFactor, viewport: { width: 1281, height: 720 } })

    test('Canvas dashes stay visible and dash gaps pick their relationship', async ({
      page
    }) => {
      const { result, errors } = await inspectDashedRelationships(page)
      expect(result.deviceScaleFactor).toBe(deviceScaleFactor)
      expect(result.backingSize).toEqual(
        result.cssSize.map((size) => Math.round(size * deviceScaleFactor))
      )
      expect(result.paintedTone).toBeLessThan(result.gapTone)
      expect(errors).toEqual([])
    })
  })
}

test('DPR2 Canvas dash gaps pick the relationship and SVG/PNG preserve endpoint markers', async ({
  page
}) => {
  const { result, errors } = await inspectDashedRelationships(page)
  expect(result.ratio).toBe(2)
  expect(result.gap).not.toEqual([71, 85, 105])
  expect(result.painted).toEqual([71, 85, 105])
  await page.getByRole('button', { name: 'Export standalone SVG' }).click()
  const svg = await page.locator('#export-status').evaluate(async (element) => {
    const output = element as HTMLOutputElement
    const document = new DOMParser().parseFromString(
      output.dataset.svg!,
      'image/svg+xml'
    )
    const image = new Image()
    image.src = output.dataset.imageUrl!
    await image.decode()
    return {
      errors: document.querySelectorAll('parsererror').length,
      dashes: [...document.querySelectorAll('path[stroke-dasharray]')].map(
        (path) => [
          path.getAttribute('stroke-dasharray'),
          path.getAttribute('stroke-dashoffset')
        ]
      ),
      circles: [...document.querySelectorAll('circle')].map((circle) =>
        Number(circle.getAttribute('r'))
      ),
      diamonds: document.querySelectorAll('polygon').length,
      width: image.naturalWidth
    }
  })
  expect(svg.errors).toBe(0)
  expect(svg.dashes).toEqual(Array(4).fill(['18 14', '3']))
  expect(svg.circles).toEqual([6, 6, 6, 6])
  expect(svg.diamonds).toBe(4)
  expect(svg.width).toBeGreaterThan(100)
  await page.getByRole('button', { name: 'Export whole graph 3×' }).click()
  const png = await page.locator('#export-status').evaluate(async (element) => {
    const output = element as HTMLOutputElement,
      metadata = JSON.parse(output.dataset.metadata!)
    const image = new Image()
    image.src = output.dataset.imageUrl!
    await image.decode()
    return {
      width: image.naturalWidth,
      expected: metadata.width,
      ratio: metadata.pixelRatio
    }
  })
  expect(png.width).toBe(png.expected)
  expect(png.ratio).toBe(3)
  expect(errors).toEqual([])
})

test.describe('DPR 1.25 after camera and size changes', () => {
  test.use({ deviceScaleFactor: 1.25, viewport: { width: 1281, height: 720 } })

  test('repaints dash and marker geometry and keeps relationship picking', async ({
    page
  }) => {
    const {
      result: before,
      errors,
      version
    } = await inspectDashedRelationships(page)
    const graph = page.locator('#graph')
    const canvas = graph.locator('canvas')
    await page.getByRole('button', { name: 'Export current view' }).click()
    await page.setViewportSize({ width: 1103, height: 721 })
    await expect
      .poll(() =>
        canvas.evaluate((surface: HTMLCanvasElement) => surface.width)
      )
      .not.toBe(before.backingSize[0])
    await expect
      .poll(
        async () =>
          JSON.parse((await canvas.getAttribute('data-edge-probe')) ?? '[]')
            .length
      )
      .toBeGreaterThan(0)
    await graph.scrollIntoViewIfNeeded()
    const after = await sampleDashedCanvas(canvas)
    expect(after.cssSize).not.toEqual(before.cssSize)
    expect(after.point).not.toEqual(before.point)
    expect(after.backingSize).toEqual(
      after.cssSize.map((size) => Math.round(size * 1.25))
    )
    expect(after.dash).toEqual(before.dash)
    expect(after.offset).toBe(before.offset)
    expect(after.radius.length).toBeGreaterThan(0)
    expect(after.radius.every((size: number) => size === 6)).toBe(true)
    expect(after.paintedTone).toBeLessThan(after.gapTone)
    const box = await canvas.boundingBox()
    if (!box) throw new Error('Resized graph canvas is unavailable')
    await page.mouse.click(box.x + after.point.x, box.y + after.point.y)
    await expect(page.locator('#edge-style-status')).toHaveAttribute(
      'data-edge-id',
      'ingest-normalize'
    )
    await expect(page.locator('#edge-style-status')).toHaveAttribute(
      'data-source-version',
      version!
    )
    expect(errors).toEqual([])
  })
})
