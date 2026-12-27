import { expect, test } from '@playwright/test'

type Owner = { id: string; screen: { x: number; y: number } }
for (const binding of ['vanilla', 'react'] as const) {
  test(`${binding} refines a region selection with endpoint edges and cancels the preview`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 1280, height: 1100 })
    await page.goto(
      binding === 'vanilla' ? '/vanilla/interaction/' : '/react/callbacks/'
    )
    await page
      .getByRole('button', {
        name: 'Select Plan + Build for group drag',
        exact: true
      })
      .click()
    const host = page.locator(
      binding === 'vanilla'
        ? '#graph'
        : '[aria-label="Keyboard callback graph"]'
    )
    const surface =
      binding === 'vanilla'
        ? host
        : page.getByRole('img', { name: 'React callback graph example' })
    const controls = page.getByRole('group', {
      name: 'Region selection controls'
    })
    // The components load the code when the pointer first reaches the graph.
    const code =
      binding === 'react'
        ? page.waitForResponse(/\/region-gesture-[^/]*\.js$/)
        : undefined
    await controls.getByLabel('Region selection', { exact: true }).check()
    await surface.hover({ position: { x: 4, y: 4 } })
    await (await code)?.finished()
    await controls.getByLabel('Region operation').selectOption('add')
    await expect(host).toHaveAttribute('data-positions', /.+/)
    const nodes = JSON.parse(
      (await host.getAttribute('data-positions'))!
    ) as Owner[]
    const get = (id: string) => nodes.find((node) => node.id === id)!.screen
    const version = await host.getAttribute('data-source-version')
    const overlay = surface.locator('[data-graphora-region]')
    const selection = async () =>
      JSON.parse((await host.getAttribute('data-selection'))!) as {
        selectedNodeIds: string[]
        selectedEdgeIds: string[]
      }
    const begin = async (
      start: { x: number; y: number },
      end: { x: number; y: number }
    ) => {
      await surface.focus()
      const box = (await surface.boundingBox())!
      await page.keyboard.down('Shift')
      await page.mouse.move(box.x + start.x, box.y + start.y)
      await page.mouse.down()
      await page.mouse.move(box.x + end.x, box.y + end.y, { steps: 3 })
      await expect(overlay).toBeVisible()
      await expect(overlay).toHaveCSS('pointer-events', 'none')
      expect(
        await surface.evaluate((element) =>
          // Firefox numbers the mouse pointer 0, the others 1.
          [0, 1].some((id) => element.hasPointerCapture(id))
        )
      ).toBe(true)
    }
    const finish = async () => {
      await page.mouse.up()
      await page.keyboard.up('Shift')
      await expect(overlay).toBeHidden()
      expect(
        await surface.evaluate((element) =>
          // Firefox numbers the mouse pointer 0, the others 1.
          [0, 1].some((id) => element.hasPointerCapture(id))
        )
      ).toBe(false)
    }
    const around = async (id: string) => {
      const node = get(id)
      await begin(
        { x: node.x - 58, y: node.y - 58 },
        { x: node.x + 58, y: node.y + 58 }
      )
      await finish()
    }
    await around('verify')
    await expect
      .poll(async () => (await selection()).selectedNodeIds)
      .toEqual(['plan', 'build', 'verify'])
    await expect(controls.locator('[data-region-result]')).toContainText(
      'verify'
    )
    await controls.getByLabel('Region operation').selectOption('subtract')
    await around('plan')
    await expect
      .poll(async () => (await selection()).selectedNodeIds)
      .toEqual(['build', 'verify'])
    await controls.getByLabel('Region operation').selectOption('replace')
    const build = get('build'),
      verify = get('verify')
    await begin(
      {
        x: Math.min(build.x, verify.x) - 58,
        y: Math.min(build.y, verify.y) - 58
      },
      {
        x: Math.max(build.x, verify.x) + 58,
        y: Math.max(build.y, verify.y) + 58
      }
    )
    await finish()
    await expect
      .poll(async () => (await selection()).selectedNodeIds.slice().sort())
      .toEqual(['build', 'verify'])
    await expect
      .poll(async () => (await selection()).selectedEdgeIds)
      .toEqual(['build-verify'])
    const beforeCancel = await selection()
    await controls.getByLabel('Region operation').selectOption('add')
    const plan = get('plan')
    await begin(
      { x: plan.x - 58, y: plan.y - 58 },
      { x: plan.x + 58, y: plan.y + 58 }
    )
    await page.keyboard.press('Escape')
    await expect(overlay).toBeHidden()
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await expect(controls.locator('[data-region-result]')).toContainText(
      'escape'
    )
    expect(await selection()).toEqual(beforeCancel)
    await expect(host).toHaveAttribute('data-source-version', version!)
  })
}
