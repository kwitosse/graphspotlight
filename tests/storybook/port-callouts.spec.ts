import { expect, test, type Locator } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=port-callouts--inspect-port-callout&viewMode=story'
type Point = { x: number; y: number }
type Anchor = { source: Point; target: Point; midpoint: Point }

async function anchor(region: Locator): Promise<Anchor> {
  const result = JSON.parse((await region.getAttribute('data-anchor'))!)
  expect(result.status).toBe('visible')
  expect(result.anchor.type).toBe('edge')
  return result.anchor
}

async function readSvg(link: Locator) {
  return link.evaluate((a: HTMLAnchorElement) => {
    const svg = decodeURIComponent(a.href.slice(a.href.indexOf(',') + 1))
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const select = (selector: string) => doc.querySelector(selector)
    const attributes = (selector: string, names: string[]) =>
      names.map((name) => select(selector)?.getAttribute(name))
    return {
      parseError: Boolean(select('parsererror')),
      viewBox: doc.documentElement
        .getAttribute('viewBox')
        ?.split(' ')
        .map(Number),
      circle: attributes('circle', ['cx', 'cy', 'r']).map(Number),
      arrow: attributes('polygon', ['points'])[0]
        ?.trim()
        .split(/[,\s]+/)
        .map(Number),
      label: attributes('rect[fill="#e7e2fb"]', [
        'x',
        'y',
        'width',
        'height'
      ]).map((value) => (value === undefined ? undefined : Number(value))),
      leader: attributes('polyline[stroke="#7656ae"]', ['points'])[0]
        ?.trim()
        .split(/[,\s]+/)
        .map(Number),
      text: [...doc.querySelectorAll('text')].map(
        (element) => element.textContent
      ),
      hasHostMarkup: Boolean(select('foreignObject, strong, handoff')),
      hasScript: Boolean(select('script')),
      containsHostNote: svg.includes('Live HTML only')
    }
  })
}

function pixel(canvas: Locator, point: Point) {
  return canvas.evaluate((element: HTMLCanvasElement, point) => {
    const bounds = element.getBoundingClientRect()
    return Array.from(
      element
        .getContext('2d')!
        .getImageData(
          Math.round(point.x * (element.width / bounds.width)),
          Math.round(point.y * (element.height / bounds.height)),
          1,
          1
        ).data
    )
  }, point)
}

for (const ratio of [1, 2]) {
  test.describe(`port-callouts DPR ${ratio}`, () => {
    test.use({
      deviceScaleFactor: ratio,
      viewport: { width: 880, height: 760 }
    })
    test('port-callouts keep painted endpoints, picking and viewport exports in CSS coordinates', async ({
      page
    }) => {
      await page.goto(story)
      const region = page.getByRole('region', { name: 'Port graph' })
      const canvas = region.locator('canvas')
      const output = page.getByLabel('Graph pick')
      await expect(canvas).toBeVisible()
      await expect(region).toHaveAccessibleDescription('LAN <handoff>')
      const description = page.getByText('LAN <handoff>', { exact: true })
      await expect(description).toHaveCount(1)
      await expect(description).toBeHidden()
      const hostNote = region.getByText('Live HTML only')
      await expect(hostNote).toBeVisible()
      await expect(region).toHaveAttribute('data-anchor', /"status":"visible"/)
      const initial = await anchor(region)
      const bounds = (await canvas.boundingBox())!
      expect(
        await canvas.evaluate((element: HTMLCanvasElement) => element.width)
      ).toBe(Math.round(bounds.width * ratio))

      const capture = page.getByRole('button', { name: 'Capture viewport' })
      await capture.click()
      const svgLink = page.getByRole('link', { name: 'Viewport SVG' })
      const svg = await readSvg(svgLink)
      expect(svg.parseError).toBe(false)
      expect(svg.viewBox).toEqual([0, 0, bounds.width, bounds.height])
      expect(svg.circle[0]).toBeCloseTo(initial.source.x + 9)
      expect(svg.circle[1]).toBeCloseTo(initial.source.y)
      expect(svg.circle[2]).toBe(9)
      expect(svg.arrow?.slice(0, 2)).toEqual([
        initial.target.x,
        initial.target.y
      ])
      expect(svg.leader?.slice(0, 2)).toEqual([
        initial.target.x,
        initial.target.y
      ])
      expect(svg.label[0]! + svg.label[2]!).toBeCloseTo(bounds.width - 12)
      expect(svg.label[1]).toBe(12)
      expect(svg.label[3]).toBe(28)
      expect(svg.text).toContain('LAN <handoff>')
      expect(svg.hasHostMarkup || svg.hasScript || svg.containsHostNote).toBe(
        false
      )
      await expect(
        page.getByRole('region', { name: 'Viewport exports' })
      ).toContainText('host-note')

      const click = (x: number, y: number) =>
        page.mouse.click(bounds.x + x, bounds.y + y)
      const markerColor = [81, 64, 166, 255]
      // Both points are beyond the thin shaft's six-pixel hit tolerance.
      const start = { x: initial.source.x + 9, y: initial.source.y + 7 }
      const tip = { x: initial.target.x - 20, y: initial.target.y + 7 }
      expect(await pixel(canvas, start)).toEqual(markerColor)
      expect(await pixel(canvas, tip)).toEqual(markerColor)
      await click(start.x, start.y)
      await expect(output).toHaveText('Edge handoff')
      const note = { x: svg.label[0]! + 4, y: svg.label[1]! + 4 }
      const leader = { x: initial.target.x, y: initial.target.y - 44 }
      await click(leader.x, initial.target.y - 25)
      await expect(output).toHaveText('Node switch')
      await click(note.x, note.y)
      await expect(output).toHaveText('Canvas background')
      await click(leader.x, leader.y)
      await expect(output).toHaveText('Canvas background')
      await click(tip.x, tip.y)
      await expect(output).toHaveText('Edge handoff')
      // The selection fades in.
      await expect.poll(() => pixel(canvas, note)).toEqual([231, 226, 251, 255])
      await expect
        .poll(() => pixel(canvas, leader))
        .toEqual([118, 86, 174, 255])

      const hostBounds = (await hostNote.boundingBox())!
      const png = await page
        .getByRole('link', { name: 'Viewport PNG (2×)' })
        .evaluate(
          async (
            link: HTMLAnchorElement,
            {
              points,
              hostBox
            }: {
              points: Point[]
              hostBox: Point & { width: number; height: number }
            }
          ) => {
            const image = new Image()
            image.src = link.href
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.width
            canvas.height = image.height
            const context = canvas.getContext('2d')!
            context.drawImage(image, 0, 0)
            const hostPixels = context.getImageData(
              Math.round(hostBox.x * 2),
              Math.round(hostBox.y * 2),
              Math.floor(hostBox.width * 2),
              Math.floor(hostBox.height * 2)
            ).data
            const background = [245, 247, 252, 255]
            return {
              hostNoteOmitted: hostPixels.every(
                (value, index) => value === background[index % 4]
              ),
              width: canvas.width,
              height: canvas.height,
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
          {
            points: [start, note, leader],
            hostBox: {
              ...hostBounds,
              x: hostBounds.x - bounds.x,
              y: hostBounds.y - bounds.y
            }
          }
        )
      expect(png).toEqual({
        hostNoteOmitted: true,
        width: bounds.width * 2,
        height: bounds.height * 2,
        pixels: [markerColor, [231, 226, 251, 255], [118, 86, 174, 255]]
      })

      await page.getByRole('button', { name: 'Zoom to 125%' }).click()
      await expect
        .poll(async () => (await anchor(region)).target.x)
        .toBeGreaterThan(initial.target.x)
      const zoomed = await anchor(region)
      await expect(region).toHaveAccessibleDescription('LAN <handoff>')
      await capture.click()
      const zoomSvg = await readSvg(svgLink)
      expect(zoomSvg.label).toEqual(svg.label)
      expect(zoomSvg.circle[2]).toBe(svg.circle[2])
      expect(zoomSvg.arrow?.slice(0, 2)).toEqual([
        zoomed.target.x,
        zoomed.target.y
      ])
      expect(zoomSvg.leader?.slice(0, 2)).toEqual([
        zoomed.target.x,
        zoomed.target.y
      ])

      await page.getByRole('button', { name: 'Inspect graph crop' }).click()
      await expect(
        page.getByRole('region', { name: 'Graph crop' })
      ).toContainText('Layers without crop bounds include port-callout.')
      const crop = await readSvg(
        page.getByRole('link', { name: 'Graph-only SVG' })
      )
      expect(crop.viewBox![2]).toBeLessThan(bounds.width)
      expect(crop.label).toEqual([undefined, undefined, undefined, undefined])
      expect(crop.leader).toBeUndefined()
      expect(crop.text).not.toContain('LAN <handoff>')
      expect(crop.circle[2]).toBe(9)
      expect(crop.arrow).toHaveLength(6)
    })
  })
}
