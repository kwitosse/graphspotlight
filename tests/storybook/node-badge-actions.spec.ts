import { expect, test, type Locator } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=node-badge-actions--inspect-status&viewMode=story'

async function center(target: Locator) {
  const rect = await target.boundingBox()
  if (!rect) throw new Error('Missing target')
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

for (const dpr of [1, 2]) {
  test.describe('badge targets at DPR ' + dpr, () => {
    test.use({ deviceScaleFactor: dpr })
    for (const zoom of [0.7, 2]) {
      test(
        'separate pointer and keyboard actions at zoom ' + zoom,
        async ({ page }) => {
          await page.goto(story)
          const graph = page.getByRole('region', { name: 'Service graph' })
          const canvas = graph.locator('canvas').first()
          const group = graph.getByRole('group', { name: 'Gateway status' })
          const alerts = group.getByRole('button', {
            name: 'Gateway, 2 alerts'
          })
          const checks = group.getByRole('button', {
            name: 'Gateway, 3 checks'
          })
          const activity = page.getByRole('status', { name: 'Graph activity' })
          const gesture = page.getByRole('status', { name: 'Card interaction' })
          await expect(alerts).toBeVisible()
          expect(await page.evaluate(() => devicePixelRatio)).toBe(dpr)
          expect(
            await canvas.evaluate(
              (c) => (c as HTMLCanvasElement).width / c.clientWidth
            )
          ).toBeCloseTo(dpr, 1)
          await page.getByRole('button', { name: 'Zoom ' + zoom + '×' }).click()
          // The row follows world coordinates, independently of the bitmap backing scale.
          const origin = await center(canvas)
          const body = { x: origin.x, y: origin.y - 42 * zoom }
          await expect
            .poll(async () => Math.round((await center(alerts)).y - body.y))
            .toBeCloseTo(Math.round(-26 * zoom - 1), 0)
          for (const [target, action] of [
            [alerts, 'alerts'],
            [checks, 'checks']
          ] as const) {
            const box = (await target.boundingBox())!
            await page.mouse.move(box.x + 3, box.y + box.height / 2)
            const tip = group.getByRole('tooltip', {
              name:
                action === 'alerts'
                  ? 'Inspect active alerts'
                  : 'Inspect passing checks'
            })
            await expect(tip).toBeVisible()
            const tipBox = (await tip.boundingBox())!
            const frame = (await canvas.boundingBox())!
            expect(tipBox.y).toBeGreaterThanOrEqual(frame.y)
            expect(tipBox.y + tipBox.height).toBeLessThanOrEqual(
              frame.y + frame.height
            )
            await page.mouse.click(box.x + 3, box.y + box.height / 2)
            await expect(activity).toContainText('gateway / ' + action)
          }
          const point = await center(checks)
          await page.mouse.move(point.x, point.y)
          await page.mouse.down()
          await page.mouse.move(body.x + 32, body.y, { steps: 8 })
          await page.mouse.up()
          await expect(gesture).toHaveText('No graph gesture')
          // Start outside the layer. Both actions are native Tab stops.
          await page
            .getByRole('button', { name: 'Inspect PNG and SVG' })
            .focus()
          await page.keyboard.press('Tab')
          await expect(alerts).toBeFocused()
          await expect(alerts).toHaveAccessibleDescription(
            'Inspect active alerts'
          )
          await expect(
            group.getByRole('tooltip', { name: 'Inspect active alerts' })
          ).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(
            group.getByRole('tooltip', { name: 'Inspect active alerts' })
          ).toHaveCount(0)
          await expect(alerts).toBeFocused()
          await page.keyboard.press('Enter')
          await expect(activity).toHaveText(
            'gateway / alerts — Certificate expiry and queue lag'
          )
          await page.keyboard.press('Tab')
          await expect(checks).toBeFocused()
          await page.keyboard.press('Space')
          await expect(activity).toHaveText(
            'gateway / checks — DNS, TLS and health endpoint passed'
          )
          await expect(gesture).toHaveText('No graph gesture')
          // A small body still has two screen-sized targets and a pickable center.
          await page
            .getByRole('button', { name: 'Toggle small Gateway card' })
            .click()
          await expect(group).toHaveAttribute('data-compact', 'true')
          await expect(checks).toHaveText('✓ 3')
          await expect(alerts).toHaveText('! 2')
          const a = (await alerts.boundingBox())!
          const b = (await checks.boundingBox())!
          expect(a.x + a.width).toBeLessThan(b.x)
          for (const box of [a, b]) {
            expect(box.width).toBeGreaterThanOrEqual(30)
            expect(box.height).toBeGreaterThanOrEqual(30)
            const bottom = box.y + box.height
            // Near the top edge the row can move below the card.
            expect(
              bottom < body.y - 18 * zoom || box.y >= body.y + 18 * zoom - 1
            ).toBe(true)
          }
          await alerts.click()
          await expect(activity).toContainText('gateway / alerts')
          await checks.click()
          await expect(activity).toContainText('gateway / checks')
          await expect(gesture).toHaveText('No graph gesture')
          await page.mouse.click(body.x, body.y)
          await expect(gesture).toHaveText('Selected gateway')
          await page.mouse.move(body.x, body.y)
          await page.mouse.down()
          await page.mouse.move(body.x + 36, body.y + 8, { steps: 8 })
          await page.mouse.up()
          await expect(gesture).toHaveText('Dragging gateway')
          await expect
            .poll(async () => (await center(checks)).x - (b.x + b.width / 2))
            .toBeGreaterThan(25)
        }
      )
    }
  })
}

test('keeps callback identity and focus across status refresh and filtering, reports actual export omission', async ({
  page
}) => {
  await page.goto(story)
  const graph = page.getByRole('region', { name: 'Service graph' })
  const node = (id: string) => graph.locator('[data-node-id="' + id + '"]')
  const alerts = node('gateway').locator('button[data-action-id="alerts"]')
  const worker = node('worker').locator('button[data-action-id="checks"]')
  const activity = page.getByRole('status', { name: 'Graph activity' })
  await alerts.focus()
  const original = await alerts.elementHandle()
  // A host data/filter update can happen while the graph owns keyboard focus.
  const update = (name: string) =>
    page
      .getByRole('button', { name })
      .evaluate((button) => (button as HTMLButtonElement).click())
  await update('Refresh Gateway status')
  await expect(alerts).toHaveAccessibleName('Gateway, 1 alert')
  await expect(alerts).toBeFocused()
  expect(await original!.evaluate((el) => el === document.activeElement)).toBe(
    true
  )
  await page.keyboard.press('Enter')
  await expect(activity).toHaveText('gateway / alerts — Queue lag persists')
  await update('Toggle Gateway filter')
  await expect(alerts).toHaveCount(0)
  await expect(graph).toBeFocused()
  await worker.focus()
  await page.keyboard.press('Space')
  await expect(activity).toHaveText(
    'worker / checks — Heartbeat and storage passed'
  )
  await original!.evaluate((button) => (button as HTMLButtonElement).click())
  await expect(activity).toContainText('worker / checks')
  await update('Toggle Gateway filter')
  await expect(alerts).toBeVisible()
  await expect(worker).toBeFocused()
  await alerts.click()
  await expect(activity).toHaveText('gateway / alerts — Queue lag persists')
  await page.getByRole('button', { name: 'Inspect PNG and SVG' }).click()
  await expect(activity).toHaveText(
    /^PNG \(\d+ × \d+\) omits service-status-actions\. SVG omits service-status-actions\.$/
  )
})
