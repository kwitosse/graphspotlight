import { readFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'

import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })

/** Opens a story. Points are given in pixels from the corner of the graph. */
async function open(page: Page, id: string) {
  await page.goto('/storybook/iframe.html?id=' + id + '&viewMode=story')
  const surface = page.locator('.surface')
  const canvas = surface.locator('canvas').first()
  await expect(canvas).toBeVisible()
  const picture = () =>
    canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  // Wait for the fitted view.
  let last = ''
  await expect
    .poll(async () => {
      const previous = last
      last = await picture()
      return last === previous
    })
    .toBe(true)
  const drag = async (from: [number, number], to: [number, number]) => {
    const { x, y } = (await surface.boundingBox())!
    await page.mouse.move(x + from[0], y + from[1])
    await page.mouse.down()
    await page.mouse.move(x + to[0], y + to[1] - 8, { steps: 4 })
    await page.mouse.move(x + to[0], y + to[1], { steps: 2 })
    await page.mouse.up()
  }
  return {
    surface,
    picture,
    drag,
    status: page.locator('.example-stage [role=status]')
  }
}

test('an indented list grows the tree while typing', async ({ page }) => {
  const { picture } = await open(page, 'typed-outline--turn-list-into-tree')
  const before = await picture()
  const list = page.getByLabel('Your list')
  await list.fill((await list.inputValue()) + '\n  Something new')
  await expect.poll(picture).not.toBe(before)
})

test('a wrong destination is marked in its row and can be fixed there', async ({
  page
}) => {
  const { status } = await open(page, 'fix-csv-rows--show-mistakes-in-the-row')
  const wrong = page.locator('input[aria-invalid=true]')
  await expect(wrong).toHaveCount(2)
  await wrong.first().fill('Lyon')
  await expect(wrong).toHaveCount(1)
  await expect(status).toContainText('1 of 8 rows does not match a city yet.')
})

test('the CSV files hold only the rows on screen', async ({ page }) => {
  await open(page, 'download-csv--download-what-you-see')
  const rows = page.locator('.example-stage tbody tr')
  const all = await rows.count()
  await page.getByRole('radio', { name: 'Asia' }).check()
  await expect.poll(() => rows.count()).toBeLessThan(all)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'deliveries.csv' }).click()
  ])
  const lines = (await readFile(await download.path(), 'utf8'))
    .trim()
    .split(/\r?\n/)
  expect(lines).toHaveLength((await rows.count()) + 1)
})

test('selected cards line up and Ctrl+Z takes it back', async ({ page }) => {
  const { surface, picture } = await open(page, 'align-cards--align-and-space')
  const before = await picture()
  await page.getByRole('button', { name: 'Align middle' }).click()
  await expect.poll(picture).not.toBe(before)
  const aligned = await picture()
  await page.getByRole('button', { name: 'Space evenly across' }).click()
  await expect.poll(picture).not.toBe(aligned)
  await surface.focus()
  await page.keyboard.press('Control+z')
  await expect.poll(picture).toBe(aligned)
})

test('a corner of the stage resizes it', async ({ page }) => {
  const { picture, drag } = await open(page, 'floor-plan--resize-by-corner')
  const before = await picture()
  await drag([709, 202], [769, 242])
  await expect.poll(picture).not.toBe(before)
})

test('keys alone resize a box, bend a line and move its end', async ({
  page
}) => {
  const { surface, picture } = await open(
    page,
    'edit-with-keys--handles-by-keyboard'
  )
  const said = surface.locator('[data-graphspotlight-handles] [role=status]')
  const handle = (name: string) => surface.getByRole('button', { name })
  await surface.focus()
  // The list of nodes and edges, then the first handle.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(handle('Start of Order to Payment')).toBeFocused()
  await page.keyboard.press('Tab')
  const before = await picture()
  await page.keyboard.press('Shift+ArrowDown')
  await expect(handle('Bend 1 of 1, Order to Payment')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(said).toContainText(/^Done, \d+ down$/)
  await expect.poll(picture).not.toBe(before)

  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(handle('End of Order to Payment')).toBeFocused()
  await page.keyboard.press('i')
  await expect(said).toHaveText('Invoice')
  await page.keyboard.press('Enter')
  await expect(handle('End of Order to Invoice')).toBeFocused()

  // Back to the list, to select a node there.
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(handle('Size of Order, top left')).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(said).toHaveText(/^\d+ by 60$/)
  await page.keyboard.press('Escape')
  await expect(said).toHaveText('Cancelled')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Escape')
})

test('a double click renames a page', async ({ page }) => {
  const { surface, status } = await open(
    page,
    'rename-pages--rename-by-double-click'
  )
  await expect(status).toHaveText('One page still needs a name.')
  await surface.dblclick({ position: { x: 254, y: 416 } })
  await page.keyboard.type('Helmets')
  await page.keyboard.press('Enter')
  await expect(status).toContainText('Helmets')
})

test('the keyboard connects to the free input of the mixer', async ({
  page
}) => {
  const { status, drag } = await open(page, 'patch-cables--connect-by-dragging')
  await drag([246, 450], [627, 289])
  await expect(status).toHaveText('Keyboard now plays through the mixer.')
})

test('a step dropped on a line joins the flow', async ({ page }) => {
  const { surface, status, picture } = await open(
    page,
    'insert-step--drop-on-connection'
  )
  const before = await picture()
  await page
    .getByRole('button', { name: 'Let it rest' })
    .dragTo(surface, { targetPosition: { x: 266, y: 162 } })
  await expect(status).toContainText(/Mix dough.*Shape loaf/)
  await expect.poll(picture).not.toBe(before)
})

test('a copied group keeps its connections and can be undone', async ({
  page
}) => {
  const { status, picture } = await open(
    page,
    'duplicate-group--copy-and-paste'
  )
  const before = await picture()
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await expect(status).toContainText('Pasted the whole group.')
  await expect.poll(picture).not.toBe(before)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(status).toHaveText('Took back the last paste.')
})

test('a click sets another table', async ({ page }) => {
  const { surface, status } = await open(page, 'seating-plan--place-templates')
  await expect(status).toHaveText('Room for 26 guests at 5 tables.')
  await surface.click({ position: { x: 760, y: 130 } })
  await expect(status).toHaveText('Room for 34 guests at 6 tables.')
})

test('orders move on with the time and keep their places', async ({ page }) => {
  const { status, picture } = await open(page, 'live-orders--follow-records')
  const text = await status.textContent()
  const before = await picture()
  await page.getByRole('slider', { name: 'Time' }).press('End')
  await expect(status).not.toHaveText(text!)
  await expect.poll(picture).not.toBe(before)
})

test('a character leaves the Graphology graph and the picture', async ({
  page
}) => {
  const { surface, status } = await open(
    page,
    'novel-characters--show-graphology'
  )
  await expect(status).toContainText('13 characters, 23 conversations.')
  await surface.click({ position: { x: 585, y: 260 } })
  await expect(status).toContainText('12 characters, 14 conversations.')
})

test('the files from the server can be opened and downloaded', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=server-export--export-from-node&viewMode=story'
  )
  const picture = page.getByAltText(
    'Delivery routes from two ports to four stores'
  )
  await expect
    .poll(() =>
      picture.evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(100)
  for (const [name, start] of [
    ['deliveries.png', '\x89PNG'],
    ['deliveries.svg', '<svg'],
    ['deliveries.pdf', '%PDF']
  ] as const) {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name }).click()
    ])
    const bytes = await readFile(await download.path(), 'latin1')
    expect(bytes.slice(0, 200)).toContain(start)
  }
})

test('a graph downloads as a PDF with letters, lines and pictures of names', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=tour-pdf--download-as-pdf&viewMode=story'
  )
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download PDF' }).click()
  const download = await waiting
  expect(download.suggestedFilename()).toBe('world-tour.pdf')
  const file = await readFile(await download.path())
  const latin = file.toString('latin1')
  expect(latin).toMatch(/^%PDF-1\.7\n/)
  expect(latin).toMatch(/startxref\n\d+\n%%EOF\n$/)

  const streams = [
    ...latin.matchAll(/<<([^\n]*)\/Length (\d+)>>\nstream\n/g)
  ].map((match) => {
    const start = match.index + match[0].length
    const data = file.subarray(start, start + Number(match[2]))
    return {
      dictionary: match[1],
      data: match[1].includes('/FlateDecode') ? inflateSync(data) : data
    }
  })
  const text = streams
    .filter(({ dictionary }) => !dictionary.includes('/Image'))
    .map(({ data }) => data.toString('latin1'))
    .join('\n')
  const hex = (value: string) => Buffer.from(value, 'latin1').toString('hex')
  expect(text).toContain(`<${hex('Berlin')}> Tj`)
  expect(text).toContain(`<${hex('São Paulo')}> Tj`)
  // Hidden text over the pictures: 東, and the first letter of Αθήνα.
  expect(text).toContain('<6771>')
  expect(text).toContain('<0391>')

  // Athens, Cairo, Mumbai and Tokyo, each with letters on a clear background.
  const masks = streams.filter(({ dictionary }) =>
    dictionary.includes('/DeviceGray')
  )
  expect(masks).toHaveLength(4)
  for (const { data } of masks) {
    expect(data.includes(0)).toBe(true)
    expect(data.filter((alpha) => alpha === 255).length).toBeGreaterThan(200)
  }
  await expect(page.locator('.toolbar output')).toContainText(
    'Αθήνα, القاهرة, मुंबई, 東京'
  )
})

test('a wide graph prints as two pages', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => {
      ;(window.top as unknown as { printed: number }).printed =
        document.images.length
    }
  })
  await page.goto(
    '/storybook/iframe.html?id=two-pages--print-across-pages&viewMode=story'
  )
  await expect(page.locator('.surface img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Print both pages' }).click()
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { printed?: number }).printed)
    )
    .toBe(2)
})

async function openDemo(page: Page, name: string) {
  await page.goto(
    `/storybook/iframe.html?id=edit-demos--vanilla-${name}&viewMode=story`
  )
  return page.frameLocator('iframe.catalog-frame')
}

test('graph and JSON text follow each other', async ({ page }) => {
  const demo = await openDemo(page, 'data-roundtrip')
  const text = demo.getByLabel('Saved graph JSON')
  const status = demo.locator('#status')
  await expect(status).toHaveText('5 nodes and 5 connections.')
  const before = await text.inputValue()
  const { x, y, width, height } = (await demo.locator('#graph').boundingBox())!
  // The API node is in the middle, below Web.
  await page.mouse.move(x + width / 2, y + height * 0.352)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + 60, y + height * 0.352, { steps: 5 })
  await page.mouse.up()
  await expect(status).toHaveText('Saved the new position of API.')
  const after = await text.inputValue()
  expect(after).not.toBe(before)
  await text.fill(after.replace(/\{ "source": "web".*\n/, ''))
  await expect(status).toHaveText('5 nodes and 4 connections.')
  await text.fill('{')
  await expect(status).toContainText('The graph keeps its last version.')
})

for (const [name, from, to] of [
  ['graphml', 'Robotics', 'Drones'],
  ['gexf', 'Olive', 'Onion']
] as const)
  test(`an edited ${name} file changes the graph and the download`, async ({
    page
  }) => {
    const demo = await openDemo(page, name)
    const status = demo.locator('#status')
    await expect(status).toContainText('read from the file.')
    const file = demo.locator('#xml')
    await file.fill((await file.inputValue()).replace(from, to))
    await expect(demo.locator('#graph')).toHaveAttribute(
      'data-snapshot',
      new RegExp(to)
    )
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      demo.getByRole('link', { name: 'Download' }).click()
    ])
    expect(await readFile(await download.path(), 'utf8')).toContain(to)
    await file.fill('<')
    await expect(status).toContainText('cannot be read yet')
  })

test('the exported file follows the format', async ({ page }) => {
  const demo = await openDemo(page, 'image-export')
  const status = demo.getByRole('status')
  const image = demo.getByAltText('Exported service dependency graph')
  await expect(status).toHaveText(/^PNG, \d+ × \d+ pixels$/)
  await demo.getByRole('button', { name: 'SVG', exact: true }).click()
  await expect(status).toHaveText(/^SVG, \d+ × \d+ pixels$/)
  await expect(image).toHaveAttribute('src', /^data:image\/svg/)
  await demo.getByRole('button', { name: 'With title and legend' }).click()
  await expect(image).toHaveAttribute('src', /^data:image\/png/)
  await expect(status).toHaveText(/^PNG/)
})

test('the world tour fits one page or continues on the next ones', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=tour-pdf--download-as-pdf&viewMode=story'
  )
  // The pages lie on the side that needs the fewest of them.
  for (const [paper, pages, size] of [
    ['One A4 page', 1, '841.89 595.28'],
    ['Poster of A4 pages', 3, '595.28 841.89']
  ] as const) {
    await page.getByLabel('Paper').selectOption({ label: paper })
    const waiting = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download PDF' }).click()
    const file = await readFile(await (await waiting).path())
    const latin = file.toString('latin1')
    expect(latin.match(/\/Type\/Page\//g)).toHaveLength(pages)
    expect(latin).toContain(`/MediaBox[0 0 ${size}]`)
    await expect(page.getByRole('status')).toContainText(`pages: ${pages}.`)
  }
})

test('a watermark lies across an SVG and in the corner of a PNG', async ({
  page
}) => {
  const { surface } = await open(page, 'mark-picture--add-watermark')
  await expect(surface.locator('canvas').first()).toBeVisible()
  await page.getByRole('button', { name: 'Create SVG' }).click()
  const svg = page.getByRole('img', { name: 'SVG picture with a watermark' })
  await expect(svg).toBeVisible()
  expect(decodeURIComponent((await svg.getAttribute('src'))!)).toMatch(
    />DRAFT<\/text><\/g><\/svg>$/
  )
  await page.getByRole('radio', { name: 'Small in a corner' }).check()
  await page.getByRole('button', { name: 'Create PNG' }).click()
  const png = page.getByRole('img', { name: 'PNG picture with a watermark' })
  await expect(png).toBeVisible()
  expect(
    await png.evaluate((image: HTMLImageElement) => image.naturalWidth)
  ).toBeGreaterThan(300)
})
