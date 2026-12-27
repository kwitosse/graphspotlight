import { expect, test, type Locator } from '@playwright/test'

/** The middles of the drawn nodes on the page, from left to right. */
const nodes = (map: Locator) =>
  map.evaluate((element) => {
    const canvas = element.querySelector('canvas')!
    const { width, height, clientWidth } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    const found: { x: number; y: number; count: number }[] = []
    for (let y = 0; y < height; y += 3)
      for (let x = 0; x < width; x += 3) {
        const at = (y * width + x) * 4
        const isFill =
          data[at + 3] === 255 && data[at + 2]! > 220 && data[at]! < 90
        if (!isFill) continue
        const node = found.find(
          (item) => Math.hypot(item.x - x, item.y - y) < 40
        )
        if (!node) found.push({ x, y, count: 1 })
        else {
          node.x = (node.x * node.count + x) / (node.count + 1)
          node.y = (node.y * node.count + y) / (node.count + 1)
          node.count += 1
        }
      }
    const { left, top } = canvas.getBoundingClientRect()
    const scale = clientWidth / width
    return found
      .filter(({ count }) => count > 20)
      .map(({ x, y }) => ({ x: left + x * scale, y: top + y * scale }))
      .sort((a, b) => a.x - b.x || a.y - b.y)
  })

test('moves, connects, deletes and undoes in React', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=react-graph-editor--small-editor&viewMode=story'
  )
  const map = page.getByLabel('Order process', { exact: true })
  const totals = page.locator('output').first()
  const undo = page.getByRole('button', { name: 'Undo' })
  await expect(totals).toHaveText('4 steps, 2 connections')
  await expect.poll(async () => (await nodes(map)).length).toBe(4)

  await page.getByRole('button', { name: 'Add step' }).click()
  await expect(totals).toHaveText('5 steps, 2 connections')
  await undo.click()
  await expect(totals).toHaveText('4 steps, 2 connections')
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(totals).toHaveText('5 steps, 2 connections')
  await expect.poll(async () => (await nodes(map)).length).toBe(5)

  // "Check stock" in the middle has both connections. They go with it.
  const drawn = await nodes(map)
  const top = Math.min(...drawn.map(({ y }) => y))
  const row = drawn.filter(({ y }) => y - top < 6)
  expect(row).toHaveLength(3)
  await page.mouse.click(row[1]!.x, row[1]!.y)
  await page.keyboard.press('Delete')
  await expect(totals).toHaveText('4 steps, 0 connections')
  await page.keyboard.press('Control+z')
  await expect(totals).toHaveText('5 steps, 2 connections')

  // Shift and drag connects, a plain drag moves.
  const drag = async (from: { x: number; y: number }, to: typeof from) => {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 8 })
    await page.mouse.up()
  }
  await page.keyboard.down('Shift')
  await drag(row[0]!, row[2]!)
  await page.keyboard.up('Shift')
  await expect(totals).toHaveText('5 steps, 3 connections')

  const target = { x: row[2]!.x, y: row[2]!.y - 90 }
  await drag(row[2]!, target)
  const isAt = async (place: typeof target) =>
    (await nodes(map)).some(
      ({ x, y }) => Math.hypot(x - place.x, y - place.y) < 12
    )
  await expect.poll(() => isAt(target)).toBe(true)
  await undo.click()
  await expect.poll(() => isAt(target)).toBe(false)
  await expect(totals).toHaveText('5 steps, 3 connections')
  await undo.click()
  await expect(totals).toHaveText('5 steps, 2 connections')
})
