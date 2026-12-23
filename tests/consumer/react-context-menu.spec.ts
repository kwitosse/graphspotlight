import { expect, test } from '@playwright/test'

test('picks node, edge and canvas at their positions before and after changing camera', async ({
  page
}) => {
  await page.goto('/?demo=context-menu')
  const surface = page.getByRole('group', { name: 'Context action graph' })
  const action = page.getByRole('button', { name: 'Inspect target' })
  const host = page.locator('.menu-host')
  await expect(surface.locator('canvas').first()).toBeVisible()
  await page.evaluate(() => {
    document.addEventListener('contextmenu', (event) => {
      document.body.dataset.contextPrevented = String(event.defaultPrevented)
    })
  })
  for (const zoom of [1, 1.5]) {
    if (zoom !== 1)
      await page.getByRole('button', { name: 'Change camera' }).click()
    const rectangle = (await surface.boundingBox())!
    const project = (x: number) => ({
      x: rectangle.x + rectangle.width / 2 + (x - (zoom === 1 ? 0 : 18)) * zoom,
      y: rectangle.y + rectangle.height / 2 - (zoom === 1 ? 0 : 11) * zoom
    })
    for (const [target, p] of [
      ['Node source', project(-95)],
      ['Edge link', project(0)],
      ['Canvas', { x: rectangle.x + 12, y: rectangle.y + 12 }]
    ] as const) {
      await page.mouse.click(p.x, p.y, { button: 'right' })
      await expect(action).toBeFocused()
      await expect(page.locator('body')).toHaveAttribute(
        'data-context-prevented',
        'true'
      )
      await action.click()
      await expect(page.getByRole('status')).toHaveText(`${target} (pointer)`)
      await expect(surface).toBeFocused()
    }
  }
  const box = (await surface.boundingBox())!
  const source = {
    x: box.x + box.width / 2 + (-95 - 18) * 1.5,
    y: box.y + box.height / 2 - 11 * 1.5
  }
  await page.mouse.move(source.x, source.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(source.x + 32, source.y + 20, { steps: 4 })
  await page.mouse.up({ button: 'right' })
  await expect(host).toHaveAttribute('data-selection-changes', '0')
  await expect(host).toHaveAttribute('data-drags', '0')
})

test('opens graph actions by keyboard and restores graph focus on Escape', async ({
  page
}) => {
  await page.goto('/?demo=context-menu')
  const surface = page.getByRole('group', { name: 'Context action graph' })
  const action = page.getByRole('button', { name: 'Inspect target' })
  await surface.focus()
  await page.keyboard.press('Shift+F10')
  await expect(action).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(action).toHaveCount(0)
  await expect(surface).toBeFocused()
  await page.keyboard.press('Shift+F10')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Canvas (keyboard)')

  const rectangle = (await surface.boundingBox())!
  await page.mouse.click(
    rectangle.x + rectangle.width / 2 - 95,
    rectangle.y + rectangle.height / 2
  )
  await page.getByRole('button', { name: 'Change camera' }).click()
  await surface.focus()
  await page.keyboard.press('ContextMenu')
  await expect(action).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Node source (keyboard)')

  await page.mouse.click(
    rectangle.x + rectangle.width / 2 - 18 * 1.5,
    rectangle.y + rectangle.height / 2 - 11 * 1.5
  )
  await surface.focus()
  await page.keyboard.press('Shift+F10')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Edge link (keyboard)')
})

test('a Graph without a callback leaves the native context event to the app', async ({
  page
}) => {
  await page.goto('/')
  const surface = page.getByRole('group', { name: 'Connection editor' })
  await expect(surface.locator('canvas').first()).toBeVisible()
  await page.evaluate(() => {
    document.addEventListener('contextmenu', (event) => {
      document.body.dataset.contextPrevented = String(event.defaultPrevented)
      event.preventDefault()
    })
  })
  await surface.click({ button: 'right' })
  await expect(page.locator('body')).toHaveAttribute(
    'data-context-prevented',
    'false'
  )
})

test('macOS Control-click reports only the context action', async ({
  page
}) => {
  await page.goto('/?demo=context-menu')
  test.skip(
    !(await page.evaluate(() => navigator.platform.startsWith('Mac'))),
    'macOS browser required'
  )
  const surface = page.getByRole('group', { name: 'Context action graph' })
  await expect(surface.locator('canvas').first()).toBeVisible()
  const box = (await surface.boundingBox())!
  await page.keyboard.down('Control')
  await page.mouse.click(box.x + box.width / 2 - 95, box.y + box.height / 2)
  await page.keyboard.up('Control')
  await expect(
    page.getByRole('button', { name: 'Inspect target' })
  ).toBeFocused()
  const host = page.locator('.menu-host')
  await expect(host).toHaveAttribute('data-selection-changes', '0')
  await expect(host).toHaveAttribute('data-drags', '0')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toHaveText('Node source (pointer)')
})
