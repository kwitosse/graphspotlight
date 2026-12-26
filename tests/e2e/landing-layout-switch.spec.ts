import { expect, test, type Page } from '@playwright/test'

const layouts = ['Hierarchy', 'Force', 'Rings', 'Circle', 'Grid']
const meaning: Record<string, string> = {
  Hierarchy: 'Data flows from left to right',
  Force: 'Linked nodes pull together',
  Rings: 'one step further away from the marked node',
  Circle: 'All nodes are equal',
  Grid: 'Names are easy to find in rows'
}
const graph = (page: Page) => page.locator('#layout-graph')
const choice = (page: Page, name: string) =>
  page
    .getByRole('radiogroup', { name: 'Layout' })
    .getByRole('radio', { name, exact: true })

async function openLayouts(page: Page) {
  await page.goto('/')
  await graph(page).scrollIntoViewIfNeeded()
  await expect(graph(page).locator('canvas')).toBeVisible()
  await expect(graph(page)).toHaveAccessibleName(
    /18 nodes and 21 links\. Orders is marked and has 5 links\.$/
  )
}

const picture = (page: Page) =>
  graph(page)
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())

/** Points where the page offers to mark a node, seen from the graph corner. */
const nodePoints = (page: Page) =>
  graph(page).evaluate((container) => {
    const box = container.getBoundingClientRect()
    const surface = container.querySelector('canvas')!
    const points: { x: number; y: number }[] = []
    for (let y = 6; y < box.height; y += 7)
      for (let x = 6; x < box.width; x += 7) {
        surface.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            clientX: box.left + x,
            clientY: box.top + y
          })
        )
        if (container.style.cursor === 'pointer') points.push({ x, y })
      }
    return points
  })

test('the layout switch loads only when it comes near', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (/\/layout-switch-[^/]+\.js$/.test(request.url()))
      requests.push(request.url())
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  await expect(graph(page).locator('canvas')).toHaveCount(0)
  expect(requests).toEqual([])
  await graph(page).scrollIntoViewIfNeeded()
  await expect(graph(page).locator('canvas')).toHaveCount(1)
  expect(requests).toHaveLength(1)
})

test('the arrow keys go through five layouts, each with its own picture and meaning', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openLayouts(page)
  await choice(page, 'Hierarchy').focus()
  const pictures = new Set<string>()
  for (const [index, name] of layouts.entries()) {
    if (index > 0) await page.keyboard.press('ArrowRight')
    await expect(choice(page, name)).toBeFocused()
    await expect(choice(page, name)).toBeChecked()
    await expect(page.locator('#layout-meaning')).toContainText(meaning[name])
    await expect
      .poll(async () => pictures.has(await picture(page)), {
        message: `${name} has its own picture`
      })
      .toBe(false)
    pictures.add(await picture(page))
  }
  expect(pictures.size).toBe(5)
  await expect(
    page.locator('.layout-choice label', { hasText: layouts.at(-1) })
  ).toHaveCSS('outline-style', 'solid')
})

test('a click marks another node and the mark survives layout and appearance changes', async ({
  page
}) => {
  // Without the movement, a found node stays where it is.
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await openLayouts(page)
  await choice(page, 'Grid').check({ force: true })
  await expect
    .poll(async () => (await nodePoints(page)).length)
    .toBeGreaterThan(17)
  const settled = (await nodePoints(page))[0]
  // The first grid row starts with the first source.
  await graph(page).click({ position: settled })
  const marked = /Shop is marked and has 2 links\.$/
  await expect(graph(page)).toHaveAccessibleName(marked)
  await choice(page, 'Rings').check({ force: true })
  await expect(graph(page)).toHaveAccessibleName(marked)
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expect(graph(page).locator('canvas')).toHaveCount(1)
  await expect(choice(page, 'Rings')).toBeChecked()
  await expect(graph(page)).toHaveAccessibleName(marked)
  await expect
    .poll(() =>
      graph(page)
        .locator('canvas')
        .evaluate((canvas: HTMLCanvasElement) => [
          ...canvas.getContext('2d')!.getImageData(1, 1, 1, 1).data
        ])
    )
    .toEqual([16, 24, 43, 255])
})

test('the layout switch fits narrow screens and leaves scrolling to the page', async ({
  page
}) => {
  await openLayouts(page)
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    ).toBe(true)
    for (const name of layouts) {
      const label = page.locator('.layout-choice label', { hasText: name })
      const bounds = (await label.boundingBox())!
      expect(bounds.height).toBeGreaterThanOrEqual(44)
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width)
    }
    await graph(page).scrollIntoViewIfNeeded()
    await expect(graph(page)).toHaveCSS('touch-action', 'pan-y')
    const before = await page.evaluate(() => scrollY)
    await graph(page).hover()
    await page.mouse.wheel(0, 200)
    await expect
      .poll(() => page.evaluate(() => scrollY))
      .toBeGreaterThan(before + 100)
  }
})
