import { expect, test, type Locator } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=group-node-template--inspect-group&viewMode=story'
type Point = { x: number; y: number }

function pixel(canvas: Locator, point: Point) {
  return canvas.evaluate((element: HTMLCanvasElement, point) => {
    const { width, height } = element.getBoundingClientRect()
    return Array.from(
      element
        .getContext('2d')!
        .getImageData(
          Math.round(point.x * (element.width / width)),
          Math.round(point.y * (element.height / height)),
          1,
          1
        ).data
    )
  }, point)
}

function vectorSummary(link: Locator) {
  return link.evaluate((element: HTMLAnchorElement) => {
    const svg = decodeURIComponent(
      element.href.slice(element.href.indexOf(',') + 1)
    )
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    return {
      wellFormed: !doc.querySelector('parsererror'),
      roundness: doc.querySelector('rect[fill="#e4efe1"]')?.getAttribute('rx'),
      templates: doc.querySelectorAll(
        'polygon[fill="#246269"], polygon[fill="#405d91"]'
      ).length,
      nativeBodies: doc.querySelectorAll('path[fill="#cfdebc"]').length,
      html:
        svg.includes('Use native node bodies') ||
        !!doc.querySelector('foreignObject'),
      words: [...doc.querySelectorAll('text')].map(
        (element) => element.textContent
      )
    }
  })
}

const background = [247, 249, 245, 255]
const group = [228, 239, 225, 255]
const teal = [36, 98, 105, 255]
const edge = [64, 90, 84, 255]

for (const dpr of [1, 2]) {
  test.describe(`group-node-template DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr, viewport: { width: 860, height: 760 } })
    test('group-node-template preserves draw bounds, native controls and export semantics', async ({
      page
    }) => {
      await page.goto(story)
      const graph = page.getByRole('region', { name: 'Relay pair graph' })
      const canvas = graph.locator('canvas')
      const output = page.getByLabel('Graph pick')
      const frame = page.getByRole('combobox', { name: 'Frame' })
      const toggle = graph.getByRole('button', {
        name: 'Use native node bodies'
      })
      const capture = page.getByRole('button', { name: 'Capture viewport' })
      const paint = (cards: string[], backgrounds: number) =>
        expect(graph).toHaveAttribute(
          'data-paint',
          JSON.stringify({ cards, backgrounds })
        )
      await paint(['intake', 'dispatch'], 1)
      await expect(toggle).toBeVisible()
      const bounds = (await canvas.boundingBox())!
      const { width, height } = bounds
      const middle = { x: width / 2, y: height / 2 }
      const intake = { x: middle.x - 76, y: middle.y }
      const corner = { x: intake.x + 29, y: intake.y + 18 }
      const fill = { x: middle.x, y: middle.y - 42 }
      const outsideCurve = { x: intake.x - 57, y: intake.y - 57 }
      const click = ({ x, y }: Point) =>
        page.mouse.click(bounds.x + x, bounds.y + y)
      expect(
        await canvas.evaluate((canvas: HTMLCanvasElement) => canvas.width)
      ).toBe(width * dpr)
      expect(await pixel(canvas, intake)).toEqual(teal)
      expect(await pixel(canvas, fill)).toEqual(group)
      expect(await pixel(canvas, outsideCurve)).toEqual(background)
      expect(await pixel(canvas, middle)).toEqual(edge)
      expect(await pixel(canvas, corner)).toEqual(group)

      await capture.click()
      const svg = page.getByRole('link', { name: 'Viewport SVG' })
      const custom = await vectorSummary(svg)
      expect(custom).toMatchObject({
        wellFormed: true,
        roundness: '18',
        templates: 2,
        nativeBodies: 0,
        html: false
      })
      expect(custom.words).toEqual(
        expect.arrayContaining(['Intake', 'Dispatch'])
      )
      // The background layer reports its size, so the crop contains all of it.
      const crop = page.getByRole('link', { name: 'Graph crop SVG' })
      await expect(crop).toHaveAttribute('data-unbounded', '')
      const bitmap = await page
        .getByRole('link', { name: 'Viewport PNG (2×)' })
        .evaluate(
          async (element: HTMLAnchorElement, points: Point[]) => {
            const image = new Image()
            image.src = element.href
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.width
            canvas.height = image.height
            const context = canvas.getContext('2d')!
            context.drawImage(image, 0, 0)
            return {
              width: image.width,
              height: image.height,
              pixels: points.map(({ x, y }) =>
                Array.from(
                  context.getImageData(
                    Math.round(x * 2),
                    Math.round(y * 2),
                    1,
                    1
                  ).data
                )
              )
            }
          },
          [intake, fill, outsideCurve, middle]
        )
      expect(bitmap).toEqual({
        // Firefox reports sizes with a small rounding error.
        width: Math.round(width * 2),
        height: Math.round(height * 2),
        pixels: [teal, group, background, edge]
      })

      await click(intake)
      await expect(output).toHaveText('Node intake')
      await click(corner)
      await expect(output).toHaveText('Canvas background')
      await click(middle)
      await expect(output).toHaveText('Edge transfer')
      await click(fill)
      await expect(output).toHaveText('Canvas background')
      await expect(output).toHaveAttribute('data-picks', '4')

      // The real HTML button wins hit-testing, even with pointer and keyboard.
      expect(
        await toggle.evaluate((button) => {
          const rect = button.getBoundingClientRect()
          return (
            document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2
            ) === button
          )
        })
      ).toBe(true)
      await toggle.click()
      await expect(toggle).toBeFocused()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await expect(output).toHaveAttribute('data-picks', '4')
      await paint([], 1)
      expect(await pixel(canvas, intake)).toEqual([207, 222, 188, 255])
      await click(corner)
      await expect(output).toHaveText('Node intake')
      await capture.click()
      expect(await vectorSummary(svg)).toMatchObject({
        templates: 0,
        nativeBodies: 2,
        html: false
      })
      await toggle.focus()
      await page.keyboard.press('Space')
      await expect(toggle).toBeFocused()
      await expect(toggle).toHaveAttribute('aria-pressed', 'false')
      await expect(output).toHaveAttribute('data-picks', '5')
      await paint(['intake', 'dispatch'], 1)

      await frame.selectOption('at edge')
      await paint(['intake', 'dispatch'], 1)
      const partial = { x: 3, y: middle.y }
      expect(await pixel(canvas, partial)).toEqual(teal)
      await click(partial)
      await expect(output).toHaveText('Node intake')
      await frame.selectOption('outside')
      await paint([], 0)
      expect(await pixel(canvas, partial)).toEqual(background)
      expect(await pixel(canvas, middle)).toEqual(background)
      await click(partial)
      await expect(output).toHaveText('Canvas background')
      await expect(toggle).toBeVisible()
      await frame.selectOption('overview')
      await paint(['intake', 'dispatch'], 1)
    })
  })
}
