import { expect, test, type Page } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=density-contours--compare-hotspots&viewMode=story'

async function openStory(page: Page) {
  // Record projected outlines from the real Canvas layer before each frame
  // completes. Backing-store sizing is asserted separately.
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype
    const { beginPath, moveTo, stroke, closePath } = prototype
    type Point = { x: number; y: number }
    const paths = new WeakMap<
      CanvasRenderingContext2D,
      {
        starts: Point[]
        closed: number
      }
    >()
    prototype.beginPath = function () {
      paths.set(this, { starts: [], closed: 0 })
      return beginPath.call(this)
    }
    prototype.moveTo = function (x, y) {
      paths.get(this)?.starts.push({ x, y })
      return moveTo.call(this, x, y)
    }
    prototype.closePath = function () {
      const path = paths.get(this)
      if (path) path.closed++
      return closePath.call(this)
    }
    prototype.stroke = function (path?: Path2D) {
      const key =
        this.strokeStyle === '#136456'
          ? 'outerContour'
          : this.strokeStyle === '#853918'
            ? 'coreContour'
            : null
      if (key) {
        this.canvas.dataset[key] = JSON.stringify({
          ...paths.get(this),
          dash: this.getLineDash(),
          scale: this.getTransform().a
        })
      }
      return path ? stroke.call(this, path) : stroke.call(this)
    }
  })
  await page.goto(story)
  const canvas = page
    .getByRole('region', { name: 'Two-district graph' })
    .locator('canvas')
  const view = page.getByLabel('Density view')
  const status = page.locator('#density-contour-result')
  await expect(status).toContainText(
    'Dashed at 4: 2 rings. Solid at 8: 2 rings.'
  )
  return { canvas, view, status }
}

test('density-contours compares thresholds and preserves graph picking and selection', async ({
  page
}) => {
  const { canvas, view, status } = await openStory(page)
  const legend = page.getByRole('list', { name: 'Contour legend' })
  await expect(legend).toContainText('Dashed outline at 4 nodes per cell')
  await expect(legend).toContainText('Solid core at 8 nodes per cell')
  const threshold = page.getByLabel('Core threshold')
  await threshold.selectOption('12')
  await expect(legend).toContainText('Solid core at 12 nodes per cell')
  await expect(status).toContainText('Solid at 12: 1 ring.')
  await expect
    .poll(
      async () =>
        JSON.parse((await canvas.getAttribute('data-core-contour'))!).closed
    )
    .toBe(1)
  await threshold.selectOption('20')
  await expect(status).toContainText('Solid at 20: 0 rings.')

  const readPick = page.getByRole('status').filter({ hasText: /^Picked/ })
  const box = (await canvas.boundingBox())!
  const click = (x: number, y: number) =>
    canvas.click({ position: { x: box.width / 2 + x, y: box.height / 2 + y } })
  await click(-108, 0)
  await expect(readPick).toHaveText('Picked Node West hub. Selected West hub.')
  for (const mode of ['cells', 'graph', 'contours']) {
    await view.selectOption(mode)
    await expect(readPick).toHaveText(
      'Picked Node West hub. Selected West hub.'
    )
    await click(0, 0)
    await expect(readPick).toHaveText(
      'Picked Edge Cross-district link. Selected Cross-district link.'
    )
    await click(0, 36)
    await expect(readPick).toHaveText('Picked Canvas. Selected None.')
    await click(-108, 0)
    await expect(readPick).toHaveText(
      'Picked Node West hub. Selected West hub.'
    )
  }
  await page.getByText('Copy the Canvas density recipe').click()
  await expect(page.locator('details[open] code')).toContainText(
    'computeDensityGrid'
  )
})

for (const dpr of [1, 2]) {
  test.describe(`density-contours at DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr, viewport: { width: 900, height: 800 } })
    test('projects paths across pan, resize and zoom, then falls back to the same cells', async ({
      page
    }) => {
      const { canvas, view, status } = await openStory(page)
      const read = () =>
        canvas.evaluate((element: HTMLCanvasElement) => ({
          cssWidth: element.getBoundingClientRect().width,
          cssHeight: element.getBoundingClientRect().height,
          width: element.width,
          height: element.height,
          outer: JSON.parse(element.dataset.outerContour!) as {
            starts: { x: number; y: number }[]
            closed: number
            dash: number[]
            scale: number
          },
          core: JSON.parse(element.dataset.coreContour!) as {
            closed: number
            dash: number[]
          }
        }))
      const initial = await read()
      expect(initial.width).toBe(Math.round(initial.cssWidth * dpr))
      expect(initial.height).toBe(Math.round(initial.cssHeight * dpr))
      expect(initial.outer).toMatchObject({
        closed: 2,
        dash: [7, 5],
        scale: dpr
      })
      expect(initial.core).toMatchObject({ closed: 2, dash: [] })
      // The first crossing goes from 2 to 6 on the vertical edge at (-176, -32).
      const initialPoint = initial.outer.starts[0]
      expect(initialPoint.x - initial.cssWidth / 2).toBeCloseTo(-132, 0)
      expect(initialPoint.y - initial.cssHeight / 2).toBeCloseTo(-36, 0)

      const box = (await canvas.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + 25)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width / 2 + 30, box.y + 45, {
        steps: 4
      })
      await page.mouse.up()
      await expect
        .poll(async () => (await read()).outer.starts[0].x)
        .toBeCloseTo(initialPoint.x + 30)
      await page.getByRole('button', { name: 'Reset camera' }).click()
      await expect
        .poll(async () => (await read()).outer.starts[0].x)
        .toBeCloseTo(initialPoint.x)

      await page.setViewportSize({ width: 580, height: 700 })
      await expect
        .poll(async () => (await read()).cssWidth)
        .toBeLessThan(initial.cssWidth)
      await expect
        .poll(async () => {
          const frame = await read()
          return frame.outer.starts[0].x - frame.cssWidth / 2
        })
        .toBeCloseTo(initialPoint.x - initial.cssWidth / 2, 0)
      const resized = await read()
      expect(resized.outer.starts[0].y - resized.cssHeight / 2).toBeCloseTo(
        initialPoint.y - initial.cssHeight / 2,
        0
      )
      expect(resized.width).toBe(Math.round(resized.cssWidth * dpr))
      expect(resized.outer.scale).toBe(dpr)

      const zoom = page.getByRole('button', { name: 'Zoom in' })
      await zoom.click()
      await expect(status).toContainText('World cell width 16.')
      await zoom.click()
      await zoom.click()
      await expect(status).toContainText(
        'Contours exceed the 2048-sample limit.'
      )
      const fallback = await canvas.evaluate((element: HTMLCanvasElement) =>
        element.toDataURL()
      )
      await view.selectOption('cells')
      await expect(status).toContainText(/^Density cells\./)
      expect(
        await canvas.evaluate((element: HTMLCanvasElement) =>
          element.toDataURL()
        )
      ).toBe(fallback)
      await view.selectOption('contours')
      await page.getByRole('button', { name: 'Reset camera' }).click()
      await expect(status).toContainText(
        'Dashed at 4: 2 rings. Solid at 8: 2 rings.'
      )
    })
  })
}
