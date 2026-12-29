import { expect, test, type Page } from '@playwright/test'

const open = async (page: Page, id: string) => {
  await page.goto(`/storybook/iframe.html?id=${id}&viewMode=story`)
  const surface = page.locator('.surface').first()
  await expect(surface.locator('canvas').first()).toBeVisible({
    timeout: 30_000
  })
  // The first frame is drawn once the page has settled.
  await page.waitForTimeout(500)
  return surface
}
const pixels = (page: Page, index = 0) =>
  page.locator('.surface').nth(index).screenshot()
const changed = async (page: Page, before: Buffer, index = 0) =>
  expect.poll(async () => before.equals(await pixels(page, index))).toBe(false)
const status = (page: Page) => page.locator('.status')

test('a drawn loop and a rectangle select delivery stops', async ({ page }) => {
  const surface = await open(page, 'select-area--select-many-nodes')
  await expect(status(page)).toHaveText('This tour has 4 stops and 31 parcels.')
  const { x, y, width, height } = (await surface.boundingBox())!
  const draw = async (points: number[][]) => {
    await page.mouse.move(x + points[0][0] * width, y + points[0][1] * height)
    await page.mouse.down()
    for (const [px, py] of points.slice(1))
      await page.mouse.move(x + px * width, y + py * height, { steps: 4 })
    await page.mouse.up()
  }
  await draw([
    [0.745, 0.12],
    [0.9, 0.12],
    [0.9, 0.75],
    [0.745, 0.75],
    [0.745, 0.12]
  ])
  await expect(status(page)).toHaveText('This tour has 2 stops and 10 parcels.')
  await page.getByRole('radio', { name: 'Rectangle' }).check()
  await draw([
    [0.01, 0.02],
    [0.99, 0.98]
  ])
  await expect(status(page)).toContainText('17 stops')
})

test('the camera stops at the edge until the limit is removed', async ({
  page
}) => {
  const surface = await open(page, 'camera-limits--keep-graph-in-view')
  const { x, y } = (await surface.boundingBox())!
  const drag = async () => {
    for (let turn = 0; turn < 3; turn++) {
      await page.mouse.move(x + 100, y + 300)
      await page.mouse.down()
      await page.mouse.move(x + 900, y + 300, { steps: 4 })
      await page.mouse.up()
    }
    await page.mouse.move(0, 0)
    await page.waitForTimeout(200)
  }
  await drag()
  const edge = await pixels(page)
  await drag()
  expect(edge.equals(await pixels(page))).toBe(true)
  await page.getByRole('checkbox').uncheck()
  await drag()
  await changed(page, edge)
})

test('the wheel pans the diagram, or zooms it', async ({ page }) => {
  const surface = await open(page, 'scroll-to-pan--scroll-to-pan')
  const start = await pixels(page)
  await surface.hover({ position: { x: 20, y: 20 } })
  await page.mouse.wheel(400, 0)
  await changed(page, start)
  await page.mouse.wheel(-400, 0)
  await expect.poll(async () => start.equals(await pixels(page))).toBe(true)
  await page.getByRole('radio', { name: 'Zooms' }).check()
  await surface.hover({ position: { x: 20, y: 20 } })
  await page.mouse.wheel(0, 200)
  await changed(page, start)
})

test('the camera flies to a group and back', async ({ page }) => {
  await open(page, 'fly-to-group--zoom-to-group')
  const all = await pixels(page)
  await page.getByRole('radio', { name: 'Sales' }).check()
  await page.waitForTimeout(1000)
  const sales = await pixels(page)
  expect(all.equals(sales)).toBe(false)
  await page.getByRole('radio', { name: 'All' }).check()
  await changed(page, sales)
})

test('a click on a line leads to its other end and back', async ({ page }) => {
  const surface = await open(page, 'follow-lines--jump-to-other-end')
  await expect(status(page)).toHaveText('You are in Paris.')
  const box = (await surface.boundingBox())!
  const middle = { x: box.width / 2, y: box.height / 2 }
  // Paris is in the middle, and the line to Zurich goes 700 to the right and
  // 300 down.
  const along = (part: number) => ({
    x: middle.x + 0.7 * part,
    y: middle.y + 0.3 * part
  })
  await surface.click({ position: along(150) })
  await expect(status(page)).toHaveText('You are in Zurich.')
  await page.waitForTimeout(600)
  await surface.click({ position: along(-150) })
  await expect(status(page)).toHaveText('You are in Paris.')

  const button = surface.getByRole('button', { name: 'Fill the whole screen' })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(async () => (await surface.boundingBox())!.height)
    // Firefox has a larger page on the whole screen.
    .toBe(await page.evaluate(() => innerHeight))
  // Not the black of the browser.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          getComputedStyle(document.fullscreenElement!).backgroundColor ===
          'rgba(0, 0, 0, 0)'
      )
    )
    .toBe(false)
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'false')
})

test('a lens follows the mouse and lets clicks through', async ({ page }) => {
  const surface = await open(page, 'lens--look-closer')
  const lens = surface.locator('[aria-hidden=true]', {
    has: page.locator('canvas')
  })
  await expect(lens).toBeHidden()
  const { x, y, width, height } = (await surface.boundingBox())!
  const picture = () =>
    lens
      .locator('canvas')
      .first()
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.mouse.move(x + width / 2, y + height * 0.35)
  await expect(lens).toBeVisible()
  const first = await picture()
  await page.mouse.move(x + width / 3, y + height * 0.6)
  await expect.poll(picture).not.toBe(first)
  const box = (await lens.boundingBox())!
  expect(box.x + box.width / 2).toBeCloseTo(x + width / 3, 0)
  await page.mouse.down()
  await expect(lens).toBeHidden()
  await page.mouse.up()
  await page.getByRole('radio', { name: 'No lens' }).check()
  await expect(lens).toHaveCount(0)
})

test('a run of the timeline becomes a video', async ({ page }) => {
  await open(page, 'video--save-a-video')
  const record = page.getByRole('button', { name: 'Record all years' })
  // WebKit on Linux has no recorder. The graph shows all the same.
  if (
    !(await page.evaluate(
      () =>
        'MediaRecorder' in globalThis &&
        'captureStream' in HTMLCanvasElement.prototype
    ))
  ) {
    await expect(status(page)).toHaveText('This browser cannot record a video.')
    await expect(record).toBeDisabled()
    return
  }
  await record.click()
  await expect(status(page)).toHaveText('Recording.')
  // Five seconds of the timeline and one for its end.
  await expect(status(page)).toHaveText(
    /^Your (MP4|WEBM) video lasts [67] seconds and has \d+ by \d+ pixels\.$/,
    { timeout: 20_000 }
  )
  const video = page.locator('video')
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.videoWidth)
    )
    .toBeGreaterThan(100)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download' }).click()
  expect((await download).suggestedFilename()).toMatch(/^tram\.(mp4|webm)$/)
})

test('a grid lies behind the graph and nodes land on it', async ({ page }) => {
  const surface = await open(page, 'background-grid--place-on-a-grid')
  const grid = surface.locator('canvas[aria-hidden]').first()
  const picture = () =>
    grid.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await expect(grid).toBeVisible()
  // The drawing comes later and is positioned as well, so it lies on top.
  await expect(surface.locator('canvas[data-graphora-renderer]')).toHaveCSS(
    'position',
    'relative'
  )
  const dots = await picture()
  await page.getByRole('radio', { name: 'Lines' }).check()
  await expect.poll(picture).not.toBe(dots)
  const lines = await picture()
  await page.getByRole('radio', { name: '40 cm' }).check()
  await expect.poll(picture).not.toBe(lines)
  const { x, y, width, height } = (await surface.boundingBox())!
  const before = await picture()
  await page.mouse.move(x + width / 2, y + height - 20)
  await page.mouse.wheel(0, 200)
  await expect.poll(picture).not.toBe(before)

  await page.getByRole('button', { name: 'Create a picture' }).click()
  const image = page.getByRole('img', { name: 'Picture of the garden' })
  await expect(image).toBeVisible()
  await page.getByRole('radio', { name: 'No grid' }).check()
  await expect(grid).toHaveCount(0)
})

test('arrow keys walk to the closest god', async ({ page }) => {
  const surface = await open(page, 'arrow-keys--move-between-nodes')
  await expect(status(page)).toHaveText('Zeus stands for the sky.')
  await surface.click({ position: { x: 10, y: 10 } })
  await page.keyboard.press('ArrowRight')
  await expect(status(page)).toHaveText('Hera stands for marriage.')
  await page.keyboard.press('ArrowDown')
  await expect(status(page)).toHaveText('Ares stands for war.')
  await page.keyboard.press('ArrowLeft')
  await expect(status(page)).toHaveText('Artemis stands for the hunt.')
})

test('the keyboard reaches people and relationships as text', async ({
  page
}) => {
  const surface = await open(page, 'screen-reader--read-graph-aloud')
  await surface.click({ position: { x: 10, y: 10 } })
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowDown')
  await expect(status(page)).toHaveText('A screen reader says: Juliet, Capulet')
  await page.keyboard.press('End')
  await expect(status(page)).toContainText('Friar Laurence marries Romeo')
})

test('dishes that do not match fade or disappear', async ({ page }) => {
  await open(page, 'fade-or-hide--fade-or-hide-others')
  const items = page.locator('[data-graphspotlight-item-list]')
  await expect(
    items.getByRole('option', { name: 'Lasagne', exact: true })
  ).toHaveCount(1)
  await page.getByRole('radio', { name: 'Hide' }).check()
  await expect(
    items.getByRole('option', { name: 'Lasagne', exact: true })
  ).toHaveCount(0)
  await expect(
    items.getByRole('option', { name: 'Pancakes', exact: true })
  ).toHaveCount(0)
  await page.getByRole('radio', { name: 'Vegetarian' }).check()
  await expect(
    items.getByRole('option', { name: 'Pancakes', exact: true })
  ).toHaveCount(1)
})

test('hidden holding companies stay visible as dashed links', async ({
  page
}) => {
  await open(page, 'bridge-hidden-nodes--keep-connections')
  const items = page.locator('[data-graphspotlight-item-list]')
  const link = items.getByRole('option', {
    name: /Vera Lindholm → Daily Courier/
  })
  await expect(link).toHaveCount(1)
  await expect(
    items.getByRole('option', { name: 'Sable Trust', exact: true })
  ).toHaveCount(0)
  await page.getByRole('checkbox').uncheck()
  await expect(link).toHaveCount(0)
  await expect(
    items.getByRole('option', { name: 'Sable Trust', exact: true })
  ).toHaveCount(1)
})

test('contours can be switched off', async ({ page }) => {
  await open(page, 'find-crowds--show-density')
  const contours = await pixels(page)
  await page.getByRole('radio', { name: 'Rides only' }).check()
  await changed(page, contours)
})

test('a selection in one view appears in the other', async ({ page }) => {
  await open(page, 'linked-views--link-two-views')
  const teamwork = await pixels(page, 1)
  await page
    .locator('.surface')
    .first()
    .getByRole('option', { name: 'Tom', exact: true })
    .dispatchEvent('click')
  await changed(page, teamwork, 1)
  await expect(
    page
      .locator('[data-graphspotlight-item-list]')
      .nth(1)
      .locator('[aria-selected=true]')
  ).toHaveText('Tom')
})

test('signs lead from city to city', async ({ page }) => {
  await open(page, 'offscreen-neighbors--point-to-neighbors')
  await page.getByRole('button', { name: 'Tokyo' }).click()
  await page.getByRole('button', { name: 'Sydney' }).click()
  await expect(page.getByRole('button', { name: 'Singapore' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Frankfurt' })).toHaveCount(0)
})

test('saved views restore the camera and the selection', async ({ page }) => {
  const surface = await open(page, 'save-views--save-and-return')
  const start = await pixels(page)
  await page.getByRole('button', { name: 'Shops' }).click()
  await changed(page, start)
  const selected = surface.locator('[aria-selected=true]')
  await expect(selected).toHaveText('Warehouse')
  await page.getByRole('button', { name: 'Save this view' }).click()
  await page.getByRole('button', { name: 'Cocoa farms' }).click()
  await expect(selected).toHaveCount(2)
  await page.getByRole('button', { name: 'My view 1' }).click()
  await expect(selected).toHaveCount(1)
  await expect(selected).toHaveText('Warehouse')
})

test('a misspelled composer is found', async ({ page }) => {
  await open(page, 'search-with-typos--find-despite-typos')
  await expect(status(page)).toHaveText('Found Tchaikovsky.')
  for (const [typed, name] of [
    ['mosart', 'Mozart'],
    ['shopin', 'Chopin']
  ]) {
    await page.getByRole('searchbox').fill(typed)
    await expect(status(page)).toHaveText(`Found ${name}.`)
  }
})

test('the look of selected nodes can be changed', async ({ page }) => {
  const surface = await open(page, 'selection-look--style-selection')
  const solid = await pixels(page)
  await page.getByRole('radio', { name: 'Ring' }).check()
  await changed(page, solid)
  await expect(surface.locator('[aria-selected=true]')).toHaveCount(9)
})

test('a right-click opens actions for one device', async ({ page }) => {
  const surface = await open(page, 'right-click-menu--open-menu')
  const start = await pixels(page)
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await expect(page.getByRole('menuitem', { name: 'Remove' })).toHaveCount(0)
  await changed(page, start)
  const { width, height } = (await surface.boundingBox())!
  // Try a grid of points until one of them hits a device.
  for (let step = 0; step < 400; step++) {
    if (await page.getByRole('menuitem', { name: 'Remove' }).count()) break
    await surface.click({
      button: 'right',
      position: {
        x: width * (0.1 + 0.04 * (step % 20)),
        y: height * (0.1 + 0.04 * Math.floor(step / 20))
      }
    })
  }
  await expect(
    page.getByRole('menuitem', { name: 'Show connections' })
  ).toBeVisible()
})

test('a language is found by country and selected', async ({ page }) => {
  await open(page, 'list-beside-graph--add-searchable-list')
  const start = await pixels(page)
  await page.getByRole('radio', { name: 'Hindi' }).check()
  await changed(page, start)
  await page.getByRole('searchbox').fill('Brazil')
  await expect(page.getByRole('radio')).toHaveCount(1)
  await page.getByRole('radio', { name: 'Portuguese' }).check()
  await expect(page.getByRole('radio', { name: 'Portuguese' })).toBeChecked()
})

test('dragging in the minimap moves the graph', async ({ page }) => {
  await open(page, 'minimap--add-minimap')
  const map = page.locator('canvas[data-node-count]')
  const { x, y, width, height } = (await map.boundingBox())!
  const start = await pixels(page)
  await page.mouse.move(x + width * 0.65, y + height * 0.62)
  await page.mouse.down()
  await page.mouse.move(x + width * 0.4, y + height * 0.4, { steps: 5 })
  await page.mouse.up()
  await changed(page, start)
})

test('the walkthrough and the time slider work in the frame', async ({
  page
}) => {
  const frame = page.frameLocator('iframe.catalog-frame')
  await page.goto(
    '/storybook/iframe.html?id=explore-demos--vanilla-investigation-story&viewMode=story'
  )
  await expect(frame.locator('#step-title')).toHaveText(
    '1. Checkout traffic at a glance'
  )
  await frame.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(frame.locator('#step-title')).toHaveText(
    '2. Two routes from gateway to Orders'
  )
  await page.goto(
    '/storybook/iframe.html?id=explore-demos--vanilla-temporal-infrastructure&viewMode=story'
  )
  await expect(frame.locator('#scrub-date')).toHaveText('14 Aug 2023')
  await frame.locator('#scrub').fill(String(Date.UTC(2020, 0, 1)))
  await expect(frame.locator('#scrub-date')).toHaveText('1 Jan 2020')
  await expect(frame.locator('#latest')).toContainText('POP South')
})
