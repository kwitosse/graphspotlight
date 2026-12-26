import { expect, test, type Locator } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=persistent-note-leader--follow-source&viewMode=story'
const storage = 'graphspotlight:synthetic-relay-note:v1'
type Point = { x: number; y: number }
type Segment = { owner: Point; box: Point }

async function lineOf(graph: Locator): Promise<Segment> {
  return JSON.parse((await graph.getAttribute('data-line'))!)
}

function readSvg(link: Locator) {
  return link.evaluate((element: HTMLAnchorElement) => {
    const svg = decodeURIComponent(
      element.href.slice(element.href.indexOf(',') + 1)
    )
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const line = doc.querySelector('line[stroke="#6941a5"]')
    return {
      line: line
        ? ['x1', 'y1', 'x2', 'y2'].map((key) => Number(line.getAttribute(key)))
        : null,
      dot: doc.querySelector('circle[fill="#6941a5"]')?.getAttribute('r'),
      text: [...doc.querySelectorAll('text, script, foreignObject')].map(
        (node) => node.textContent
      ),
      hasMarkup: !!doc.querySelector(
        'parsererror, script, foreignObject, route'
      )
    }
  })
}

function compareLine(svg: number[] | null, line: Segment) {
  expect(svg).not.toBeNull()
  const coordinates = [line.owner.x, line.owner.y, line.box.x, line.box.y]
  coordinates.forEach((value, index) =>
    expect(svg![index]).toBeCloseTo(value, 3)
  )
}

test('persistent-note-leader follows the chosen source through pointer, keyboard, drag, layout and zoom', async ({
  page
}) => {
  await page.goto(story)
  const graph = page.getByRole('region', { name: 'Relay graph with note' })
  const canvas = graph.locator('canvas')
  const status = page.getByLabel('Note status')
  const caption = page.getByLabel('Note text')
  const capture = page.getByRole('button', { name: 'Capture viewport' })
  const svgLink = page.getByRole('link', { name: 'Viewport SVG' })
  const saved = () => page.evaluate((key) => localStorage.getItem(key), storage)
  const aim = async (point: Point) => {
    await canvas.scrollIntoViewIfNeeded()
    const rect = (await canvas.boundingBox())!
    return { x: rect.x + point.x, y: rect.y + point.y }
  }
  await expect(status).toHaveText('Note visible · relay-west')
  await expect(caption).toHaveText('Review <route>')
  const first = await lineOf(graph)
  const bounds = (await canvas.boundingBox())!

  await capture.click()
  const svg = await readSvg(svgLink)
  compareLine(svg.line, first)
  expect(svg.dot).toBe('4')
  expect(svg.text).toContain('Review <route>')
  expect(svg.text.filter((text) => text === 'Relay')).toHaveLength(2)
  expect(svg.hasMarkup).toBe(false)

  const sample = { x: first.owner.x, y: (first.owner.y + first.box.y) / 2 }
  const png = await page
    .getByRole('link', { name: 'Viewport PNG (2×)' })
    .evaluate(async (link: HTMLAnchorElement, point: Point) => {
      const image = new Image()
      image.src = link.href
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return {
        size: [image.width, image.height],
        pixel: Array.from(
          context.getImageData(
            Math.round(point.x * 2),
            Math.round(point.y * 2),
            1,
            1
          ).data
        )
      }
    }, sample)
  expect(png).toEqual({
    // Firefox reports sizes with a small rounding error.
    size: [Math.round(bounds.width * 2), Math.round(bounds.height * 2)],
    pixel: [105, 65, 165, 255]
  })
  await page.getByRole('button', { name: 'Inspect graph crop' }).click()
  const cropLink = page.getByRole('link', { name: 'Graph crop SVG' })
  await expect(cropLink).toHaveAttribute(
    'data-unbounded',
    'relay-note-leader, relay-note-text'
  )
  const crop = await readSvg(cropLink)
  expect(crop.line).toBeNull()
  expect(crop.text).not.toContain('Review <route>')
  await expect(caption).toHaveText('Review <route>')

  // The second node has the same display name. The pointer sends its ID.
  const target = await aim({ x: first.owner.x + 144, y: first.owner.y })
  await page.mouse.click(target.x, target.y)
  await expect(status).toHaveText('Note visible · relay-east')
  const east = await lineOf(graph)
  expect(east.owner.x - first.owner.x).toBeCloseTo(144)
  await page
    .getByRole('button', { name: 'Attach to west relay' })
    .press('Space')
  await expect(status).toHaveText('Note visible · relay-west')
  await page
    .getByRole('button', { name: 'Attach to east relay' })
    .press('Enter')
  await expect(status).toHaveText('Note visible · relay-east')
  const save = page.getByRole('button', { name: 'Save note document' })
  await save.click()
  const document = await saved()
  expect(JSON.parse(document!)).toEqual({
    version: 1,
    annotations: [
      {
        id: 'relay-review',
        text: 'Review <route>',
        anchor: { type: 'node', id: 'relay-east' },
        screenOffset: { x: 0, y: -82 }
      }
    ]
  })

  const dragStart = await aim(east.owner)
  await page.mouse.move(dragStart.x, dragStart.y)
  await page.mouse.down()
  await page.mouse.move(dragStart.x + 30, dragStart.y - 24, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () => (await lineOf(graph)).owner.x)
    .toBeCloseTo(east.owner.x + 30)
  const dragged = await lineOf(graph)
  expect(dragged.owner.y).toBeCloseTo(east.owner.y - 24)
  expect(dragged.owner.y - dragged.box.y).toBeCloseTo(east.owner.y - east.box.y)
  await expect(status).toHaveText('Note visible · relay-east')

  await page.getByRole('button', { name: 'Rearrange graph' }).click()
  await expect
    .poll(async () => (await lineOf(graph)).owner.y)
    .toBeCloseTo(bounds.height / 2 + 66)
  const layout = await lineOf(graph)
  expect(layout.owner.x).toBeCloseTo(bounds.width / 2 + 45)
  expect(layout.owner.y - layout.box.y).toBeCloseTo(east.owner.y - east.box.y)
  await page.getByRole('button', { name: 'Zoom to 125%' }).click()
  await expect
    .poll(async () => (await lineOf(graph)).owner.x)
    .toBeCloseTo(bounds.width / 2 + 45 * 1.25)
  const zoomed = await lineOf(graph)
  expect(zoomed.owner.y).toBeCloseTo(bounds.height / 2 + 66 * 1.25)
  expect(zoomed.owner.y - zoomed.box.y).toBeCloseTo(east.owner.y - east.box.y)
  await capture.click()
  compareLine((await readSvg(svgLink)).line, zoomed)
  await save.click()
  expect(await saved()).toBe(document)

  await page.getByRole('button', { name: 'Hide noted source' }).click()
  await expect(status).toHaveText('Source hidden by the view · relay-east')
  await expect(caption).toHaveText('Review <route>')
  await expect(graph).toHaveAttribute('data-line', 'null')
  await capture.click()
  expect(await readSvg(svgLink)).toMatchObject({ line: null, text: ['Relay'] })
  await page.getByRole('button', { name: 'Show hidden source' }).click()
  await expect(status).toHaveText('Note visible · relay-east')
  expect(await lineOf(graph)).toEqual(zoomed)

  await page.getByRole('button', { name: 'Remove noted source' }).click()
  await expect(status).toHaveText('Source missing · relay-east')
  await expect(caption).toHaveText('Review <route>')
  await expect(graph).toHaveAttribute('data-line', 'null')
  await capture.click()
  expect(await readSvg(svgLink)).toMatchObject({ line: null, text: ['Relay'] })
  await save.click()
  expect(await saved()).toBe(document)
  await page.reload()
  await expect(page.getByLabel('Note storage')).toHaveText(
    'Restored the saved note document.'
  )
  await expect(status).toHaveText('Note visible · relay-east')
  await expect(graph).not.toHaveAttribute('data-line', 'null')
  await page.getByRole('button', { name: 'Delete note' }).click()
  await expect(status).toHaveText('No note')
  await save.click()
  expect(JSON.parse((await saved())!)).toEqual({ version: 1, annotations: [] })
  await page.reload()
  await expect(status).toHaveText('No note')
  await expect(graph).toHaveAttribute('data-line', 'null')
})

test('persistent-note-leader distinguishes covered and off-frame anchors in saved notes', async ({
  page
}) => {
  await page.goto(story)
  const status = page.getByLabel('Note status')
  const graph = page.getByRole('region', { name: 'Relay graph with note' })
  const saved = () => page.evaluate((key) => localStorage.getItem(key), storage)

  async function restore(screenOffset?: Point) {
    const document = {
      version: 1,
      annotations: [
        {
          id: 'relay-review',
          text: 'Review <route>',
          anchor: { type: 'node', id: 'relay-east' },
          ...(screenOffset ? { screenOffset } : {})
        }
      ]
    }
    const json = JSON.stringify(document, null, 2)
    await page.evaluate(({ key, json }) => localStorage.setItem(key, json), {
      key: storage,
      json
    })
    await page.reload()
    await expect(page.getByLabel('Note storage')).toHaveText(
      'Restored the saved note document.'
    )
    expect(await saved()).toBe(json)
    return document
  }

  const legacy = await restore()
  await expect(status).toHaveText(
    'Note visible · relay-east · Anchor covered by the note'
  )
  await expect(graph).toHaveAttribute('data-line', 'null')
  await page.getByRole('button', { name: 'Capture viewport' }).click()
  const svg = await readSvg(page.getByRole('link', { name: 'Viewport SVG' }))
  expect(svg.line).toBeNull()
  expect(svg.text).toContain('Review <route>')
  await page.getByRole('button', { name: 'Save note document' }).click()
  expect(JSON.parse((await saved())!)).toEqual(legacy)

  await restore({ x: -48, y: 0 })
  await graph.evaluate((element) => {
    element.style.width = '140px'
  })
  await expect(status).toHaveText(
    'Note visible · relay-east · Leader outside the frame'
  )
  await expect(graph).toHaveAttribute('data-line', 'null')
})

test('persistent-note-leader rejects a foreign saved owner and keeps controls usable at 320px', async ({
  browser,
  browserName,
  baseURL
}) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 760 },
    // Firefox has no mobile mode.
    isMobile: browserName !== 'firefox',
    hasTouch: true
  })
  try {
    await page.addInitScript(
      ({ key }) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            annotations: [
              {
                id: 'relay-review',
                text: 'Unrelated example',
                anchor: { type: 'node', id: 'elsewhere' }
              }
            ]
          })
        )
      },
      { key: storage }
    )
    await page.goto(baseURL + story)
    const status = page.getByLabel('Note status')
    await expect(status).toHaveText('Note visible · relay-west')
    await expect(page.getByLabel('Note storage')).toHaveText(
      'Saved note unavailable. Showing the example.'
    )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320)
    await page.getByRole('button', { name: 'Attach to east relay' }).tap()
    await expect(status).toHaveText('Note visible · relay-east')
    await expect(page.getByLabel('Note text')).toHaveText('Review <route>')
  } finally {
    await page.close()
  }
})
