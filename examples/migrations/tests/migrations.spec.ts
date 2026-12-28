import { expect, test, type Page } from '@playwright/test'

const slow = [217, 119, 6]
const ok = [22, 163, 74]

/** Count the pixels of a color on all canvases and find their center. */
async function paint(page: Page, color: number[]) {
  const graph = page.locator('.graph')
  // A WebGL canvas cannot be read after it was drawn, so read a screenshot.
  const picture = page.url().includes('/sigma/before')
    ? (await graph.screenshot()).toString('base64')
    : undefined
  return graph.evaluate(
    async (host, { color, picture }) => {
      const [red, green, blue] = color
      const found = { count: 0, x: 0, y: 0 }
      const origin = host.getBoundingClientRect()
      let canvases = [...host.querySelectorAll('canvas')]
      if (picture) {
        const image = new Image()
        image.src = `data:image/png;base64,${picture}`
        await image.decode()
        const copy = document.createElement('canvas')
        copy.width = image.width
        copy.height = image.height
        copy.getContext('2d')!.drawImage(image, 0, 0)
        canvases = [copy]
      }
      for (const canvas of canvases) {
        if (!canvas.width || !canvas.height) continue
        const box = (picture ? host : canvas).getBoundingClientRect()
        const { data, width } = canvas
          .getContext('2d')!
          .getImageData(0, 0, canvas.width, canvas.height)
        for (let i = 0; i < data.length; i += 4) {
          if (
            data[i + 3] !== 255 ||
            Math.abs(data[i]! - red!) > 1 ||
            Math.abs(data[i + 1]! - green!) > 1 ||
            Math.abs(data[i + 2]! - blue!) > 1
          )
            continue
          const pixel = i / 4
          found.count++
          found.x +=
            box.x - origin.x + ((pixel % width) * box.width) / canvas.width
          found.y +=
            box.y -
            origin.y +
            (Math.floor(pixel / width) * box.height) / canvas.height
        }
      }
      found.x /= found.count
      found.y /= found.count
      return found
    },
    { color, picture }
  )
}

/** Wait until the node stops moving. vis-network runs a simulation. */
async function settled(page: Page, color: number[]) {
  let last = await paint(page, color)
  await expect
    .poll(
      async () => {
        const next = await paint(page, color)
        const moved = Math.hypot(next.x - last.x, next.y - last.y)
        last = next
        return next.count > 0 && moved < 0.2
      },
      { intervals: [400], timeout: 20_000 }
    )
    .toBe(true)
  return last
}

const problems: string[] = []
test.beforeEach(({ page }) => {
  problems.length = 0
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
})
test.afterEach(() => expect(problems).toEqual([]))

test('react-flow/before arranges, selects and adds', async ({ page }) => {
  await page.goto('/react-flow/before.html')
  await expect(page.locator('.react-flow__node')).toHaveCount(6)
  await page.getByText('Checkout', { exact: true }).click()
  await expect(page.getByText('Checkout: slow')).toBeVisible()
  await page.getByRole('button', { name: 'Add Payments' }).click()
  await expect(page.locator('.react-flow__node')).toHaveCount(7)
  await expect(page.locator('.react-flow__edge')).toHaveCount(7)
  await page.screenshot({ path: test.info().outputPath('page.png') })
})

for (const example of [
  'cytoscape/before',
  'sigma/before',
  'vis-network/before',
  'react-force-graph/before',
  'react-flow/after',
  'cytoscape/after',
  'sigma/after',
  'vis-network/after',
  'react-force-graph/after',
  'yfiles/after',
  'gojs/after'
])
  test(`${example} arranges, selects and adds`, async ({ page }) => {
    await page.goto(`/${example}.html`)
    const checkout = await settled(page, slow)
    const before = await settled(page, ok)
    // react-force-graph looks for the node under the pointer once in a while.
    if (example === 'react-force-graph/before') {
      await page.locator('.graph').hover({ position: checkout })
      await page.waitForTimeout(1000)
    }
    await page.locator('.graph').click({ position: checkout })
    await expect(page.getByText('Checkout: slow')).toBeVisible()
    // Clear the highlight, so that all nodes have their full color again.
    // Sigma.js zooms in on two clicks within 300 ms, wherever they are.
    if (example === 'sigma/before') await page.waitForTimeout(400)
    await page.locator('.graph').click({ position: { x: 8, y: 8 } })
    await expect(page.getByText('Select a service.')).toBeVisible()

    await page.getByRole('button', { name: 'Add Payments' }).click()
    await page.screenshot({ path: test.info().outputPath('page.png') })
    await expect
      .poll(async () => (await paint(page, ok)).count / before.count)
      .toBeGreaterThan(/after|sigma/.test(example) ? 1.1 : 0.2)
    if (example.endsWith('after')) {
      const { x, y } = await settled(page, slow)
      expect(Math.hypot(x - checkout.x, y - checkout.y)).toBeLessThan(1)
    }
    await page.screenshot({ path: test.info().outputPath('page.png') })
  })

test('react-flow/before shows a service selected with the keyboard', async ({
  page
}) => {
  await page.goto('/react-flow/before.html')
  await page.locator('.react-flow__node', { hasText: 'Checkout' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Checkout: slow')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Select a service.')).toBeVisible()
})

test('react-flow/after shows a service selected with the keyboard', async ({
  page
}) => {
  await page.goto('/react-flow/after.html')
  await settled(page, slow)
  await page.getByRole('listbox').focus()
  // The list starts at the first service. Checkout is the third.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(page.getByText('Checkout: slow')).toBeVisible()
})
