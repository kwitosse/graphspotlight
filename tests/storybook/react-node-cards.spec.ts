import { expect, test } from '@playwright/test'

test('draws, drags and arranges React cards', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=react-node-cards--own-components&viewMode=story'
  )
  const map = page.getByRole('group', { name: 'Services as cards' })
  const card = (name: string) =>
    map.locator('[data-graphspotlight-card]').filter({ hasText: name })
  const box = async (name: string) => (await card(name).boundingBox())!
  const all = ['Web shop', 'Gateway', 'Orders', 'Payment', 'Stock', 'Shipping']

  // All cards are inside the frame, and none covers another.
  await expect(card('Shipping')).toBeVisible()
  const frame = (await map.boundingBox())!
  await expect
    .poll(async () => {
      const boxes = await Promise.all(all.map(box))
      const isInside = boxes.every(
        ({ x, y, width, height }) =>
          x >= frame.x &&
          y >= frame.y &&
          x + width <= frame.x + frame.width &&
          y + height <= frame.y + frame.height
      )
      const overlaps = boxes.some((a, i) =>
        boxes
          .slice(i + 1)
          .some(
            (b) =>
              a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height
          )
      )
      return isInside && !overlaps
    })
    .toBe(true)

  // A press on the text is a press on the node. A button keeps its own click.
  const status = page.getByRole('status')
  await card('Web shop').getByText('Storefront').click()
  await expect(status).toHaveText('Clicked web.')
  await card('Orders').getByRole('button').click()
  await expect(card('Orders').getByRole('button')).toHaveText('Watching')
  await expect(status).toHaveText('Clicked web.')

  const before = await box('Stock')
  const grip = (await card('Stock').getByText('Warehouse').boundingBox())!
  // The middle of the text: its height depends on the fonts and the zoom, and a
  // button follows right below.
  const grab = { x: grip.x + 8, y: grip.y + grip.height / 2 }
  await page.mouse.move(grab.x, grab.y)
  await page.mouse.down()
  await page.mouse.move(grab.x + 30, grab.y - 20, { steps: 4 })
  await page.mouse.up()
  await expect
    .poll(async () => Math.round((await box('Stock')).x - before.x))
    .toBe(30)

  // The cards pass through places between the two layouts.
  const places = map.evaluate(
    (element) =>
      new Promise<number>((resolve) => {
        const seen = new Set<string>()
        const node = [
          ...element.querySelectorAll<HTMLElement>('[data-graphspotlight-card]')
        ].find((item) => item.textContent?.includes('Web shop'))!
        const end = performance.now() + 2000
        const look = () => {
          seen.add(node.style.transform)
          if (performance.now() < end) requestAnimationFrame(look)
          else resolve(seen.size)
        }
        look()
      })
  )
  await page.getByRole('button', { name: 'Network' }).click()
  // At least one between the first and the last. A slow browser draws few.
  expect(await places).toBeGreaterThan(2)

  // A click beside the cards, but inside the box, closes the group.
  await page.getByRole('button', { name: 'Layers' }).click()
  await expect
    .poll(async () => (await box('Payment')).y - (await box('Orders')).y)
    .toBeGreaterThan(80)
  await page.waitForTimeout(600)
  const payment = await box('Payment')
  await page.mouse.click(payment.x - 6, payment.y + payment.height / 2)
  await expect(card('Payment')).toHaveCount(0)
  await page.getByRole('button', { name: 'Find Shipping' }).click()
  await expect(card('Shipping')).toBeVisible()
  await expect
    .poll(async () => {
      const { x, width } = await box('Shipping')
      return Math.abs(x + width / 2 - frame.x - frame.width / 2)
    })
    .toBeLessThan(3)
  expect(errors).toEqual([])
})
