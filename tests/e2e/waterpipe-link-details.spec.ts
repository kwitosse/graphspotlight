import { expect, test, type Page } from '@playwright/test'

type Demo = {
  edgePicks(): number
  viewport(): { x: number; y: number; zoom: number }
  removeLink(id: string): void
  moveNode(id: string, x: number, y: number): void
}

declare global {
  interface Window {
    waterpipeDemo: Demo
  }
}

const picks = (page: Page) =>
  page.evaluate(() => window.waterpipeDemo.edgePicks())
const viewportOf = (page: Page) =>
  page.evaluate(() => window.waterpipeDemo.viewport())

const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )

test('Link details open from the selected pipe without reaching the graph', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/waterpipe/')
  const actions = page.locator('.link-action button')
  const select = page.getByRole('combobox', { name: 'Link', exact: true })
  const dialog = page.getByRole('dialog')
  const center = async () => {
    const box = (await actions.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  // Exactly one action, on the initially selected parallel pipe.
  await expect(actions).toHaveCount(1)
  await expect(actions).toHaveAttribute('data-edge', 'primary')
  const action = page.getByRole('button', {
    name: 'Open link details: Core → Access · Primary'
  })
  await expect(action).toBeVisible()

  // Nothing covers the action: the topmost element at its center is the button.
  const point = await center()
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest('button')?.dataset.edge,
      point
    )
  ).toBe('primary')

  // Pointer activation opens the primary ID and starts no pick or gesture.
  const viewport = await viewportOf(page)
  await page.mouse.click(point.x, point.y)
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('[data-field="id"]')).toHaveText('primary')
  await expect(dialog.locator('[data-field="name"]')).toHaveText(
    'Core → Access · Primary'
  )
  expect(await picks(page)).toBe(0)
  expect(await viewportOf(page)).toEqual(viewport)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(action).toBeFocused()

  // A drag that starts on the action does not pan the graph either.
  await page.mouse.move(point.x, point.y)
  await page.mouse.down()
  await page.mouse.move(point.x + 40, point.y + 30, { steps: 6 })
  await page.mouse.up()
  expect(await viewportOf(page)).toEqual(viewport)
  if (await dialog.isVisible()) await page.keyboard.press('Escape')

  // Switching to the parallel pipe moves the single action to that ID.
  await select.selectOption('secondary')
  await expect(actions).toHaveCount(1)
  await expect(actions).toHaveAttribute('data-edge', 'secondary')
  const secondary = page.getByRole('button', {
    name: 'Open link details: Core → Access · Secondary'
  })
  await select.focus()
  // Keyboard: the action is in the tab order after the graph controls.
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab')
    if (await secondary.evaluate((el) => el === document.activeElement)) break
  }
  await expect(secondary).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.locator('[data-field="id"]')).toHaveText('secondary')
  expect(await picks(page)).toBe(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(secondary).toBeFocused()

  // Pan, zoom and changed geometry keep the action on the same pipe.
  const graph = (await page.locator('#graph canvas').boundingBox())!
  const before = await center()
  await page.mouse.move(graph.x + 40, graph.y + 30)
  await page.mouse.down()
  await page.mouse.move(graph.x + 80, graph.y + 55, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () => (await center()).x - before.x)
    .toBeCloseTo(40, 0)
  expect((await center()).y - before.y).toBeCloseTo(25, 0)
  await page.mouse.move(graph.x + graph.width / 2, graph.y + graph.height / 2)
  await page.mouse.wheel(0, -200)
  await frames(page)
  const zoomed = await center()
  await page.evaluate(() => window.waterpipeDemo.moveNode('access', 235, -110))
  await frames(page)
  const moved = await center()
  expect(Math.hypot(moved.x - zoomed.x, moved.y - zoomed.y)).toBeGreaterThan(8)
  await expect(actions).toHaveCount(1)
  await expect(actions).toHaveAttribute('data-edge', 'secondary')
  await actions.click()
  await expect(dialog.locator('[data-field="id"]')).toHaveText('secondary')
  await page.keyboard.press('Escape')

  // Filtering the focused pipe hands focus to the link list, which still
  // reaches the hidden link's details.
  await expect(secondary).toBeFocused()
  await page
    .locator('#show-backup')
    .evaluate((el: HTMLInputElement) => el.click())
  await expect(actions).toHaveCount(0)
  await expect(select).toBeFocused()
  await page.getByRole('button', { name: 'Link details' }).click()
  await expect(dialog.locator('[data-field="id"]')).toHaveText('secondary')
  await expect(dialog.locator('[data-field="visibility"]')).toHaveText(
    'Hidden by filter'
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Link details' })).toBeFocused()

  // Removing the pipe while its details are open falls back to the link list.
  await select.selectOption('wan')
  await expect(actions).toHaveAttribute('data-edge', 'wan')
  await actions.click()
  await expect(dialog.locator('[data-field="id"]')).toHaveText('wan')
  await page.evaluate(() => window.waterpipeDemo.removeLink('wan'))
  await frames(page)
  await expect(actions).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(select).toBeFocused()

  expect(await picks(page)).toBe(0)
  expect(errors).toEqual([])
})

test('the mobile Details button leaves every utilization value visible', async ({
  page
}) => {
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 852 })
    await page.goto('/vanilla/waterpipe/')
    const button = page.locator('.link-action button')
    await expect(button).toBeVisible()
    await frames(page)
    const action = (await button.boundingBox())!
    expect(action.height).toBeGreaterThanOrEqual(24)
    const labels = page.locator('.badges [data-edge]:visible')
    await expect(labels).toHaveCount(4)
    for (const label of await labels.all()) {
      const box = (await label.boundingBox())!
      expect(
        box.x + box.width <= action.x ||
          action.x + action.width <= box.x ||
          box.y + box.height <= action.y ||
          action.y + action.height <= box.y
      ).toBe(true)
    }
  }
})
