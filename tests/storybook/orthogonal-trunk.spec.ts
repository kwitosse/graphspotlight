import { expect, test, type Locator } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=orthogonal-trunk--inspect-original-edges&viewMode=story'
const heading = 'Merge parallel edges into one trunk'
const colors = ['#075985', '#0f766e', '#9a3412', '#6b21a8']
const selected = '#be185d'
type Point = { x: number; y: number }

async function probe(
  graph: Locator,
  name: 'branch' | 'trunk' | 'copy'
): Promise<Point> {
  const canvas = graph.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = (await canvas.boundingBox())!
  const point = JSON.parse((await graph.getAttribute('data-probes'))!)[
    name
  ] as Point
  return { x: box.x + point.x, y: box.y + point.y }
}

async function readSvg(link: Locator, strokes: string[]) {
  return link.evaluate((element: HTMLAnchorElement, colors) => {
    const data = decodeURIComponent(
      element.href.slice(element.href.indexOf(',') + 1)
    )
    const doc = new DOMParser().parseFromString(data, 'image/svg+xml')
    return {
      parserError: doc.querySelector('parsererror') !== null,
      edges: colors.map((stroke) =>
        Array.from(
          // The glow of a selected edge is a second, translucent path.
          doc.querySelectorAll('path[stroke="' + stroke + '"]:not([opacity])'),
          (path) => path.getAttribute('d')
        )
      ),
      arrowCounts: colors.map(
        (color) => doc.querySelectorAll('polygon[fill="' + color + '"]').length
      )
    }
  }, strokes)
}

test('orthogonal-trunk picks an original branch and makes overlap explicit in Canvas and export', async ({
  page
}) => {
  await page.goto(story)
  await expect(
    page.getByRole('heading', { name: heading, level: 1, exact: true })
  ).toBeVisible()
  const graph = page.getByRole('region', { name: 'Orthogonal routes' })
  const outcome = page.getByRole('status', { name: 'Routing outcome' })
  const inspection = page.getByRole('status', { name: 'Edge inspection' })
  const payload = page.getByRole('button', {
    name: 'payload · dispatch → archive'
  })
  const copy = page.getByRole('button', { name: 'copy · relay → audit' })
  await expect(outcome).toHaveText('Shared trunk accepted.')
  let point = await probe(graph, 'branch')
  await page.mouse.click(point.x, point.y)
  await expect(inspection).toHaveText('Original edge payload')
  await expect(payload).toHaveAttribute('aria-pressed', 'true')
  point = await probe(graph, 'trunk')
  await page.mouse.click(point.x, point.y)
  await expect(inspection).toHaveText(
    'Overlapping paths: payload, copy. Choose an original edge.'
  )
  await expect(payload).toHaveAttribute('aria-pressed', 'true')
  await expect(copy).toHaveAttribute('aria-pressed', 'false')
  await copy.press('Enter')
  await expect(inspection).toHaveText('Original edge copy')
  await expect(copy).toBeFocused()
  await expect(copy).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'Capture viewport' }).click()
  const svg = await readSvg(page.getByRole('link', { name: 'Viewport SVG' }), [
    colors[0],
    selected,
    colors[2],
    colors[3]
  ])
  expect(svg.parserError).toBe(false)
  expect(svg.edges.every((paths) => paths.length === 1 && paths[0])).toBe(true)
  expect(svg.edges[0]).not.toEqual(svg.edges[1])
  expect(svg.arrowCounts).toEqual([1, 1, 1, 1])
  const canvas = graph.locator('canvas')
  const bounds = (await canvas.boundingBox())!
  const trunk = JSON.parse((await graph.getAttribute('data-probes'))!)
    .trunk as Point
  const png = await page
    .getByRole('link', { name: 'Viewport PNG (2×)' })
    .evaluate(async (link: HTMLAnchorElement, at: Point) => {
      const image = new Image()
      image.src = link.href
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return {
        size: [canvas.width, canvas.height],
        pixel: Array.from(
          context.getImageData(Math.round(at.x * 2), Math.round(at.y * 2), 1, 1)
            .data
        )
      }
    }, trunk)
  expect(png.size).toEqual([bounds.width * 2, bounds.height * 2])
  expect(png.pixel).toEqual([190, 24, 93, 255])
})

test('orthogonal-trunk uses a complete set of independent routes when the gate blocks it at 320px', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(story)
  const outcome = page.getByRole('status', { name: 'Routing outcome' })
  const counts = page.getByLabel('Fixture counts')
  await expect(outcome).toHaveText('Shared trunk accepted.')
  await expect(counts).toContainText('Shared length: 194.')
  const blocked = page.getByRole('button', { name: 'Block the trunk' })
  await blocked.press('Enter')
  await expect(outcome).toHaveText(
    'Trunk blocked by gate. Showing all four independent routes.'
  )
  await expect(blocked).toBeFocused()
  await expect(counts).toContainText('Shared length: 0.')
  const edges = page.getByRole('group', { name: 'Original edges' })
  await expect(edges.getByRole('button')).toHaveCount(4)
  await edges
    .getByRole('button', { name: 'receipt · archive → dispatch' })
    .press('Space')
  await expect(
    page.getByRole('status', { name: 'Edge inspection' })
  ).toHaveText('Original edge receipt')
  await page.getByRole('button', { name: 'Capture viewport' }).click()
  const svg = await readSvg(page.getByRole('link', { name: 'Viewport SVG' }), [
    ...colors.slice(0, 3),
    selected
  ])
  expect(svg.edges.map((paths) => paths.length)).toEqual([1, 1, 1, 1])
  expect(svg.arrowCounts).toEqual([1, 1, 1, 1])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  )
})
