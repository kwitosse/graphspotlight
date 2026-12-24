import { devices, expect, test, type Page } from '@playwright/test'

// Synthetic Chromium touch. It checks the contract, not a physical device.
const phone = devices['Pixel 7']
test.use({
  viewport: phone.viewport,
  hasTouch: true,
  isMobile: true
})

type Point = { x: number; y: number }

async function open(page: Page) {
  await page.goto('/vanilla/edge-editing/')
  await page.getByRole('button', { name: 'Turn on edit mode' }).tap()
  await expect
    .poll(() =>
      page.evaluate(() => window.__GRAPHORA_EDITING__!.ports().length)
    )
    .toBeGreaterThan(0)
  await page.locator('#graph').scrollIntoViewIfNeeded()
}

async function touchDrag(page: Page, from: Point, to: Point) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: Point) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [{ ...at, id: 1 }] : []
    })
  await send('touchStart', from)
  for (let step = 1; step <= 6; step++)
    await send('touchMove', {
      x: from.x + ((to.x - from.x) * step) / 6,
      y: from.y + ((to.y - from.y) * step) / 6
    })
  await send('touchEnd')
  await session.detach()
}

async function onPage(page: Page, at: Point): Promise<Point> {
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  return { x: box.x + at.x, y: box.y + at.y }
}

async function endpoint(page: Page, edgeId: string) {
  const find = () =>
    page.evaluate(
      (id) =>
        window
          .__GRAPHORA_EDITING__!.endpoints()
          .find((item) => String(item.edgeId) === id && item.end === 'target')
          ?.point ?? null,
      edgeId
    )
  await expect.poll(find).not.toBeNull()
  return onPage(page, (await find())!)
}

const status = (page: Page) => page.locator('#status')

test('a finger beside the handle reconnects, resizes and bends', async ({
  page
}) => {
  test.skip(
    test.info().project.name !== 'chromium',
    'Needs the Chromium DevTools protocol.'
  )
  await open(page)
  const list = page.getByRole('list', { name: 'Connections' })
  await list.getByRole('button', { name: /^router-switch:/ }).tap()
  await page.locator('#graph').scrollIntoViewIfNeeded()
  const end = await endpoint(page, 'router-switch')
  const firewall = await page.evaluate(
    () =>
      window
        .__GRAPHORA_EDITING__!.ports()
        .find((item) => item.nodeId === 'firewall' && item.portId === 'in')!
        .point
  )
  await touchDrag(
    page,
    { x: end.x - 6, y: end.y - 17 },
    await onPage(page, firewall)
  )
  await expect(status(page)).toHaveText('Reconnected router-switch.')

  const tool = async (kind: 'resize' | 'bend-add', id: string) => {
    const find = () =>
      page.evaluate(
        ([k, i]) =>
          window
            .__GRAPHORA_EDITING__!.toolHandles()
            .find((item) => item.kind === k && String(item.id) === i)?.point ??
          null,
        [kind, id] as const
      )
    await expect.poll(find).not.toBeNull()
    return onPage(page, (await find())!)
  }
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectNodes(['server'])
  )
  const corner = await tool('resize', 'server')
  await touchDrag(
    page,
    { x: corner.x + 12, y: corner.y + 12 },
    { x: corner.x + 20, y: corner.y + 20 }
  )
  await expect(status(page)).toHaveText('Resized server.')

  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectEdge('isp-router')
  )
  const middle = await tool('bend-add', 'isp-router')
  await touchDrag(
    page,
    { x: middle.x, y: middle.y + 16 },
    { x: middle.x, y: middle.y - 60 }
  )
  await expect(status(page)).toHaveText('Added a bend to isp-router.')
})

test('a connection can be selected, deleted and restored by touch alone', async ({
  page
}) => {
  await open(page)
  const remove = page.getByRole('button', { name: 'Delete connection' })
  await expect(remove).toBeDisabled()
  const row = page.getByRole('button', { name: /^switch-server:/ })
  await row.tap()
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await remove.tap()
  await expect(status(page)).toHaveText('Deleted switch-server.')
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: /^Undo/ }).tap()
  await expect(row).toHaveCount(1)
})

test('keyboard selects and deletes a connection without losing focus', async ({
  page
}) => {
  await open(page)
  const graph = page.getByRole('group', { name: 'Network diagram with ports' })
  await expect(graph).toHaveAccessibleDescription(/Turn on edit mode/)
  const row = page.getByRole('button', { name: /^router-switch:/ })
  await row.focus()
  await page.keyboard.press('Space')
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toBeFocused()
  const remove = page.getByRole('button', { name: 'Delete connection' })
  await remove.focus()
  await page.keyboard.press('Enter')
  await expect(status(page)).toHaveText('Deleted router-switch.')
  await expect(graph).toBeFocused()
  await page.keyboard.press('Control+Z')
  await expect(row).toHaveCount(1)
  // A graph change keeps the focused row in place.
  const other = page.getByRole('button', { name: /^isp-router:/ })
  await other.focus()
  await page.evaluate(() =>
    document.querySelector<HTMLButtonElement>('#redo')!.click()
  )
  await expect(row).toHaveCount(0)
  await expect(other).toBeFocused()
})
