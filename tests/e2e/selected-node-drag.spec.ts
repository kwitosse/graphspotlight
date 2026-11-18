import { expect, test } from '@playwright/test'

type NodePosition = {
  id: string
  position: { x: number; y: number }
  screen: { x: number; y: number }
}
for (const binding of ['vanilla', 'react'] as const) {
  test(`${binding} selected nodes share one world delta and Escape keeps the last atomic move`, async ({
    page
  }) => {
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
    await expect(host).toHaveAttribute('data-positions', /.+/)
    const surface =
      binding === 'vanilla'
        ? host
        : page.getByRole('img', { name: 'React callback graph example' })
    await surface.focus()
    // Positions and zoom must belong to the completed group-drag render.
    await expect(host).toHaveAttribute('data-zoom', '1.6')
    const initial = JSON.parse(
      (await host.getAttribute('data-positions'))!
    ) as NodePosition[]
    const first = initial.find((node) => node.id === 'plan')!,
      second = initial.find((node) => node.id === 'build')!,
      version = Number(await host.getAttribute('data-source-version'))
    const box = (await surface.boundingBox())!
    await page.mouse.move(box.x + first.screen.x, box.y + first.screen.y)
    await page.mouse.down()
    await page.mouse.move(
      box.x + first.screen.x + 64,
      box.y + first.screen.y + 32
    )
    await expect
      .poll(async () => Number(await host.getAttribute('data-source-version')))
      .toBe(version + 1)
    const moved = JSON.parse(
      (await host.getAttribute('data-positions'))!
    ) as NodePosition[]
    const a = moved.find((node) => node.id === 'plan')!,
      b = moved.find((node) => node.id === 'build')!
    expect(a.position.x - first.position.x).toBeCloseTo(40, 8)
    expect(a.position.y - first.position.y).toBeCloseTo(20, 8)
    expect(b.position.x - a.position.x).toBeCloseTo(
      second.position.x - first.position.x,
      8
    )
    expect(b.position.y - a.position.y).toBeCloseTo(
      second.position.y - first.position.y,
      8
    )
    await page.keyboard.press('Escape')
    await expect(host).toHaveAttribute('data-group-end', 'escape')
    await page.mouse.move(
      box.x + first.screen.x + 100,
      box.y + first.screen.y + 70
    )
    await page.mouse.up()
    await expect(host).toHaveAttribute(
      'data-source-version',
      String(version + 1)
    )
    const final = JSON.parse(
      (await host.getAttribute('data-positions'))!
    ) as NodePosition[]
    expect(final.map((node) => node.position)).toEqual(
      moved.map((node) => node.position)
    )
    await expect(page.locator('#status')).toContainText('2 nodes: escape')
  })
}
