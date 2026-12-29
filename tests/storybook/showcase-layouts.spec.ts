import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

// The positions below belong to this window size.
test.use({ viewport: { width: 1280, height: 900 } })

const open = async (page: Page, id: string) => {
  await page.goto('/storybook/iframe.html?id=' + id + '&viewMode=story')
  const surface = page.locator('.surface')
  await expect(surface.locator('canvas').first()).toBeVisible()
  const pixels = () =>
    surface
      .locator('canvas')
      .first()
      .evaluate((node: HTMLCanvasElement) => node.toDataURL())
  // The first layout has settled when two reads in a row agree.
  let previous = ''
  await expect
    .poll(async () => {
      const current = await pixels()
      const settled = current === previous
      previous = current
      return settled
    })
    .toBe(true)
  return {
    surface,
    pixels,
    status: page.locator('.example-stage [role="status"].status')
  }
}

/** Click or drag a node, found by its position in the desktop stage. */
async function at(page: Page, x: number, y: number) {
  const box = (await page.locator('.surface').boundingBox())!
  return { x: box.x + box.width * x, y: box.y + box.height * y }
}

test('choose a layout moves the same nodes into each arrangement', async ({
  page
}) => {
  const { pixels, status } = await open(page, 'choose-layout--compare-layouts')
  const seen = new Set([await pixels()])
  for (const [name, text] of [
    ['Rings', 'Rings show'],
    ['Circle', 'A circle'],
    ['Force', 'A force layout'],
    ['Tree', 'A tree']
  ]) {
    await page.getByRole('radio', { name }).check({ force: true })
    await expect(status).toContainText(text)
    await expect.poll(async () => seen.has(await pixels())).toBe(false)
    seen.add(await pixels())
  }
})

test('nodes move to the chosen layout unless motion is reduced', async ({
  page
}) => {
  /** How many different pictures appear in the second after the choice. */
  const pictures = async () => {
    await open(page, 'choose-layout--compare-layouts')
    await page.evaluate(() => {
      const canvas =
        document.querySelector<HTMLCanvasElement>('.surface canvas')!
      const seen = new Set<string>()
      const look = () => {
        seen.add(canvas.toDataURL())
        requestAnimationFrame(look)
      }
      look()
      Object.assign(window, { seen })
    })
    await page.getByRole('radio', { name: 'Circle' }).check({ force: true })
    await page.waitForTimeout(1000)
    return page.evaluate(
      () => (window as unknown as { seen: Set<string> }).seen.size
    )
  }
  // WebKit without a graphics card draws only a few frames in that second.
  expect(await pictures()).toBeGreaterThan(3)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await pictures()).toBeLessThanOrEqual(3)
})

test('new devices join without changing the known ones', async ({ page }) => {
  const { pixels, status } = await open(page, 'grow-graph--add-without-moving')
  const before = await pixels()
  const add = page.getByRole('button', { name: 'Add a device' })
  await add.click()
  await expect(status).toHaveText('Vacuum joined Hall. Nothing else moved.')
  await expect.poll(pixels).not.toBe(before)
  for (let count = 0; count < 4; count++) await add.click()
  await expect(add).toBeDisabled()
})

test('new services join along the arrows', async ({ page }) => {
  const { pixels, status } = await open(page, 'grow-flow--follow-the-arrows')
  const before = await pixels()
  const add = page.getByRole('button', { name: 'Add a service' })
  await add.click()
  await expect(status).toHaveText(
    'Partners calls API, so it lands on the left.'
  )
  await expect.poll(pixels).not.toBe(before)
  for (let count = 0; count < 8; count++) await add.click()
  await expect(add).toBeDisabled()
})

test('tasks keep their order while a renovation plan grows', async ({
  page
}) => {
  const { pixels, status } = await open(page, 'keep-order--stable-hierarchy')
  const add = page.getByRole('button', { name: 'Add a task' })
  const remove = page.getByRole('button', { name: 'Remove it' })
  const kept = 'All tasks kept their order.'
  for (const task of ['Skip hire', 'Heating', 'Scaffold', 'Balcony']) {
    const before = await pixels()
    await add.click()
    await expect(status).toHaveText(`${task} is the newest task. ${kept}`)
    await expect.poll(pixels).not.toBe(before)
    await expect(status).toContainText(kept)
  }
  await remove.click()
  await expect(status).toHaveText(`Scaffold is the newest task. ${kept}`)

  // Without the option, the same steps reorder the columns.
  await page.getByRole('checkbox', { name: 'Keep the order' }).uncheck()
  await expect(status).toContainText('changed places')
})

test('a changed plan loses its crossings while nobody uses it', async ({
  page
}) => {
  const { pixels, status } = await open(page, 'tidy-up--quiet-moments')
  const next = page.getByRole('button', { name: 'Plan the next day' })
  for (const day of [2, 3]) {
    await next.click()
    await expect(status).toHaveText(`Day ${day}.`)
  }
  await pixels()
  const before = await pixels()
  await page.getByRole('checkbox', { name: 'Tidy up' }).check()
  await expect(status).toContainText('instead of', { timeout: 15_000 })
  await expect(status).toContainText('Tidy, with', { timeout: 60_000 })
  expect(await pixels()).not.toBe(before)
})

test('the data decides between layers and the usual picture', async ({
  page
}) => {
  const { pixels, status } = await open(page, 'let-it-choose--layers-or-not')
  await expect(status).toContainText('In layers')
  const layers = await pixels()
  await page.getByRole('radio', { name: 'Water' }).check({ force: true })
  await expect(status).toContainText('lead back to the start')
  expect(await pixels()).not.toBe(layers)
  await page.getByRole('radio', { name: 'Neighbors' }).check({ force: true })
  await expect(status).toContainText('have no direction')
  await page.getByRole('radio', { name: 'Bread' }).check({ force: true })
  await expect(status).toContainText('In layers')
})

test('nodes grow when a picture gets compact', async ({ page }) => {
  const { status } = await open(page, 'how-compact--closer-together')
  const slider = page.getByRole('slider', { name: 'How compact' })
  const width = async () =>
    Number(/(\d+) pixels/.exec((await status.textContent()) ?? '')?.[1])
  await expect.poll(width).toBeGreaterThan(0)
  const airy = await width()
  await slider.fill('1')
  await expect.poll(width).toBeGreaterThan(1.5 * airy)
  await slider.fill('0')
  await expect.poll(width).toBeLessThan(1.3 * airy)
})

test('rules change where the steps of an order stand', async ({ page }) => {
  const { pixels, status } = await open(page, 'layer-rules--set-rules')
  await expect(status).toContainText('one straight line')
  const impossible = page.getByRole('checkbox', { name: 'Cancelled on' })
  await impossible.check()
  await expect(status).toContainText(
    'The main path is not straight at "Cancelled". "Delivered", "Cancelled" share a layer.'
  )
  await impossible.uncheck()
  await expect(status).toContainText('one straight line')
  const seen = new Set([await pixels()])
  for (const [name, text] of [
    ['Refunded first', 'Every order ends in the last layer.'],
    ['Endings in the last layer', 'Endings come right after'],
    ['Usual way straight', 'The usual way bends.']
  ] as const) {
    await page.getByRole('checkbox', { name }).uncheck()
    await expect(status).toContainText(text)
    await expect.poll(async () => seen.has(await pixels())).toBe(false)
    seen.add(await pixels())
  }
})

test('a long recipe folds into rows and its tools into a block', async ({
  page
}) => {
  const { pixels, status } = await open(page, 'fold-layers--fit-long-shapes')
  await expect(status).toHaveText('The recipe wraps like a text.')
  const folded = await pixels()
  await page.getByRole('checkbox', { name: 'Tools as a block' }).uncheck()
  await expect.poll(pixels).not.toBe(folded)
  const long = await pixels()
  await page.getByRole('checkbox', { name: 'next row' }).uncheck()
  await expect(status).toContainText('one long line')
  await expect.poll(pixels).not.toBe(long)
})

test('shops follow a warehouse that was dragged', async ({ page }) => {
  const { pixels } = await open(page, 'fixed-nodes--arrange-around-fixed')
  const from = await at(page, 0.738, 0.379)
  const to = await at(page, 0.87, 0.6)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  const dragging = await pixels()
  await page.mouse.up()
  // Only the shops move after the release.
  await expect.poll(pixels).not.toBe(dragging)
})

test('a click puts another person at the top of the tree', async ({ page }) => {
  const { pixels, status } = await open(page, 'reroot-tree--put-anyone-on-top')
  await expect(status).toContainText('Olivia leads the company')
  const before = await pixels()
  const aisha = await at(page, 0.45, 0.592)
  await page.mouse.click(aisha.x, aisha.y)
  await expect(status).toHaveText(
    'Aisha reports to Priya and manages Yuki, Omar, Ruth.'
  )
  await expect.poll(pixels).not.toBe(before)
})

test('the number of passes changes the distances', async ({ page }) => {
  const { pixels, status } = await open(page, 'pass-map--pull-closer')
  await expect(status).toContainText('26 passes')
  const before = await pixels()
  await page.getByRole('radio', { name: 'Same for all' }).check({ force: true })
  await expect(status).toContainText('same target length')
  await expect.poll(pixels).not.toBe(before)
})

test('overlapping cities move apart and back', async ({ page }) => {
  const { pixels, status } = await open(page, 'remove-overlaps--separate-nodes')
  const before = await pixels()
  const toggle = page.getByRole('checkbox', { name: 'Remove overlaps' })
  await toggle.check()
  await expect(status).toContainText('No two cities overlap')
  await expect.poll(pixels).not.toBe(before)
  await toggle.uncheck()
  await expect(status).toContainText('exact place')
})

test('a click on the timeline shows which tasks wait', async ({ page }) => {
  const { pixels, status } = await open(page, 'time-axis--place-on-timeline')
  await expect(status).toContainText('If Manuscript is late, 5 tasks wait')
  const before = await pixels()
  const cover = await at(page, 0.295, 0.62)
  await page.mouse.click(cover.x, cover.y)
  await expect(status).toHaveText(
    'If Cover ideas is late, 3 tasks wait: Cover, Paper order, Printing.'
  )
  await expect.poll(pixels).not.toBe(before)
})

test('the grid demo swaps rows and columns in the frame', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=visuals-demos--vanilla-grid-layout&viewMode=story'
  )
  const frame = page.frameLocator('iframe.catalog-frame')
  const canvas = frame.locator('canvas').first()
  await expect(canvas).toBeVisible()
  const pixels = () =>
    canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL())
  const before = await pixels()
  await frame.getByRole('checkbox', { name: 'One column per app' }).check()
  await expect.poll(pixels).not.toBe(before)
})

test('every layout example arranges its graph without an error', async ({
  page
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  // A failed layout goes to the console, not to the page.
  page.on('console', (entry) => {
    if (entry.type() === 'error') errors.push(entry.text())
  })
  const examples: { id: string }[] = JSON.parse(
    readFileSync(
      new URL(
        '../../apps/storybook/content/showcase/layouts.json',
        import.meta.url
      ),
      'utf8'
    )
  )
  for (const { id } of examples)
    await test.step(id, async () => {
      await open(page, id)
      expect(errors, id).toEqual([])
    })
})

test('a mind map makes room for a new idea', async ({ page }) => {
  const { pixels, status } = await open(page, 'mind-map-layout--plan-a-trip')
  await expect(status).toContainText('13 ideas')
  const before = await pixels()
  await page.getByRole('button', { name: 'Add to See' }).click()
  await expect(status).toContainText('14 ideas')
  await expect.poll(async () => (await pixels()) === before).toBe(false)
  await expect(page.getByRole('button', { name: 'Add to See' })).toBeDisabled()
})

test('layout options rearrange the same graph', async ({ page }) => {
  for (const [id, choice] of [
    ['dendrogram-layout--animal-families', 'Straight'],
    ['force-atlas-layout--forum-topics', 'Tight']
  ]) {
    const { pixels } = await open(page, id)
    const before = await pixels()
    await page.getByRole('radio', { name: choice }).check({ force: true })
    await expect.poll(async () => (await pixels()) === before).toBe(false)
  }
})

test('a click puts another table in the middle of the lineage', async ({
  page
}) => {
  const { surface, status } = await open(page, 'lineage-layout--trace-a-table')
  await expect(status).toContainText('customers uses data from 7 places')
  // The first table on the left is a source, so nothing comes before it.
  const box = (await surface.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.08, box.y + box.height * 0.4)
  await expect(status).toContainText('Card payments uses data from 0 places')
})

test('a lasso and a layout arrange only the selected people', async ({
  page
}) => {
  const { pixels, status } = await open(
    page,
    'arrange-part--arrange-selected-nodes-only'
  )
  await expect(status).toHaveText(/^7 people selected/)
  const start = await pixels()
  const press = async (name: string) => {
    const before = await pixels()
    await page.getByRole('button', { name, exact: true }).click()
    await expect.poll(pixels).not.toBe(before)
  }
  for (const name of ['Circle', 'Grid', 'Layers']) {
    await press(name)
    await expect(status).toHaveText(
      `${name}: 7 people arranged, the rest stayed.`
    )
  }

  // The people glide to their places. A loop drawn meanwhile selects nobody.
  const arrive = async () => {
    let last = ''
    await expect
      .poll(async () => {
        const current = await pixels()
        const settled = current === last
        last = current
        return settled
      })
      .toBe(true)
  }
  await arrive()
  // A loop around the staff on the left leaves the players in their layers.
  const corners = [
    await at(page, 0.02, 0.03),
    await at(page, 0.42, 0.03),
    await at(page, 0.42, 0.97),
    await at(page, 0.02, 0.97)
  ]
  await page.mouse.move(corners[0].x, corners[0].y)
  await page.mouse.down()
  for (const { x, y } of [...corners.slice(1), corners[0]])
    await page.mouse.move(x, y, { steps: 4 })
  await page.mouse.up()
  await expect(status).toHaveText(/^4 people selected/)
  await press('Grid')
  await expect(status).toHaveText('Grid: 4 people arranged, the rest stayed.')
  // The text comes before the first step. Undo would bring back that picture.
  await arrive()
  await press('Undo')
  await expect(status).toHaveText('One step back.')
  expect(await pixels()).not.toBe(start)
})

test('each ring of a network gets a circle', async ({ page }) => {
  const { pixels, status } = await open(page, 'network-rings--circle-per-ring')
  await expect(status).toContainText('Each ring is a circle')
  const parts = await pixels()
  await page
    .getByRole('radio', { name: 'One circle', exact: true })
    .check({ force: true })
  await expect(status).toContainText('share one circle')
  await expect.poll(async () => (await pixels()) === parts).toBe(false)
})
