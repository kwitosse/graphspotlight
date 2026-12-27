import { expect, test } from '@playwright/test'

test('auto-pan keeps the dragged node under the pointer and stops on release or unmount', async ({
  page
}) => {
  await page.goto('/react/callbacks/?autopan')
  const host = page.getByLabel('Keyboard callback graph', { exact: true })
  const surface = page.getByRole('img', {
    name: 'React callback graph example'
  })
  await expect(host).toHaveAttribute('data-positions', /.+/)
  const box = (await surface.boundingBox())!
  const node = async () =>
    (
      JSON.parse((await host.getAttribute('data-positions'))!) as {
        id: string
        screen: { x: number; y: number }
      }[]
    ).find(({ id }) => id === 'plan')!.screen
  const center = async () => Number(await host.getAttribute('data-center-x'))
  const initial = await center()
  const plan = await node()
  await page.mouse.move(box.x + plan.x, box.y + plan.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 6, box.y + plan.y - 12)
  await expect.poll(center).toBeGreaterThan(initial + 50)
  // Firefox and WebKit report pointer positions in whole pixels.
  await expect
    .poll(async () => Math.abs((await node()).x - (box.width - 6)))
    .toBeLessThan(1)
  await page.mouse.up()
  await expect(page.getByLabel('Drag lifecycle')).toHaveText('completed')
  const lastCamera = async () =>
    Number(await host.getAttribute('data-navigation-center-x'))
  const stopped = await lastCamera()
  await page.waitForTimeout(100)
  expect(await lastCamera()).toBeCloseTo(stopped, 0)

  const after = await node()
  await page.mouse.move(box.x + after.x, box.y + after.y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 3, box.y + after.y - 12)
  await page
    .getByRole('button', { name: 'Unmount graph' })
    .evaluate((button) => button.click())
  await expect(surface).toHaveCount(0)
  await page.mouse.up()
})

test('a region can start over a node and remain active during camera auto-pan, then Escape cancels it', async ({
  page
}) => {
  await page.goto('/react/callbacks/?autopan&region-elements')
  const host = page.getByLabel('Keyboard callback graph', { exact: true })
  const surface = page.getByRole('img', {
    name: 'React callback graph example'
  })
  await expect(host).toHaveAttribute('data-positions', /.+/)
  // The code loads when the pointer first reaches the graph.
  const code = page.waitForResponse(/\/region-gesture-[^/]*\.js$/)
  await page.getByRole('checkbox', { name: 'Region selection' }).check()
  await surface.hover({ position: { x: 4, y: 4 } })
  await (await code).finished()
  const box = (await surface.boundingBox())!
  const center = async () => Number(await host.getAttribute('data-center-x'))
  const initial = await center()
  const plan = (
    JSON.parse((await host.getAttribute('data-positions'))!) as {
      id: string
      screen: { x: number; y: number }
    }[]
  ).find(({ id }) => id === 'plan')!.screen
  const transitions = await surface.evaluateHandle((element) => {
    const phases: (string | null)[] = []
    const observer = new MutationObserver((records) => {
      phases.push(...records.map(({ oldValue }) => oldValue))
      phases.push(element.getAttribute('data-region-phase'))
    })
    observer.observe(element, {
      attributes: true,
      attributeFilter: ['data-region-phase'],
      attributeOldValue: true
    })
    return { phases, observer }
  })
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x + plan.x, box.y + plan.y)
  await page.mouse.down()
  // A Shift press on an element stays a possible click until the drag crosses
  // the threshold. One move can then publish both started and updated.
  await expect(surface).not.toHaveAttribute('data-region-phase', /.+/)
  await page.mouse.move(box.x + box.width - 6, box.y + plan.y + 25)
  await page.keyboard.up('Shift')
  await expect.poll(center).toBeGreaterThan(initial + 50)
  await expect(surface).toHaveAttribute('data-region-phase', 'updated')
  const phases = await transitions.evaluate(({ phases, observer }) => {
    observer.disconnect()
    return phases
  })
  expect(phases).toContain('started')
  expect(phases.indexOf('started')).toBeLessThan(phases.indexOf('updated'))
  await expect(page.getByLabel('Drag lifecycle')).toHaveText('Ready')
  await page.keyboard.press('Escape')
  await expect(surface).toHaveAttribute('data-region-phase', 'cancelled')
  const lastCamera = async () =>
    Number(await host.getAttribute('data-navigation-center-x'))
  const stopped = await lastCamera()
  await page.waitForTimeout(100)
  expect(await lastCamera()).toBeCloseTo(stopped, 0)
  await page.mouse.up()
})
