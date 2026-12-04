import { expect, test } from '@playwright/test'

test('viewport readout frames measured labels and keeps a zoom anchor fixed', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=viewport-readout--frame-measured-graph&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await action('Fit node centers')
  const centered = await data()
  expect(centered.event).toMatchObject({
    type: 'viewport:fit',
    bounds: { minX: -130, maxX: 115, minY: -40, maxY: 52 }
  })
  await action('Measure painted fit')
  const measured = await data()
  expect(measured.viewport).toEqual(centered.viewport)
  expect(measured.event).toBeUndefined()
  await action('Fit painted nodes and labels')
  const painted = await data()
  expect(painted.viewport).toEqual(measured.target)
  expect(painted.viewport.zoom).toBeLessThan(centered.viewport.zoom)
  expect(painted.usableArea).toMatchObject({ left: 92, top: 22 })
  expect(
    painted.nodes.every(
      ({ center }: { center: { x: number; y: number } }) =>
        center.x > painted.usableArea.left &&
        center.x < painted.usableArea.right &&
        center.y > painted.usableArea.top &&
        center.y < painted.usableArea.bottom
    )
  ).toBe(true)

  await action('Pan by 45 × −25 px')
  const panned = await data()
  expect(panned.event).toMatchObject({
    type: 'viewport:panned',
    delta: { x: 45, y: -25 }
  })
  expect(panned.nodes[0].center.x - painted.nodes[0].center.x).toBeCloseTo(45)
  expect(panned.nodes[0].center.y - painted.nodes[0].center.y).toBeCloseTo(-25)
  await action('Zoom about an anchor')
  const zoom = (await data()).event
  expect(zoom.type).toBe('viewport:zoomed')
  expect(zoom.current.zoom).toBeGreaterThan(zoom.previous.zoom)
  expect(zoom.worldBefore.x).toBeCloseTo(zoom.worldAfter.x)
  expect(zoom.worldBefore.y).toBeCloseTo(zoom.worldAfter.y)
  await action('Reset camera')
  expect((await data()).event).toMatchObject({
    type: 'viewport:changed',
    reason: 'set',
    current: { zoom: 1 }
  })

  await action('Animate fit below the zoom floor')
  await expect.poll(async () => (await data()).action).toBe('animate fit')
  const animated = await data()
  expect(animated.viewport).toEqual(animated.target)
  expect(animated.viewport.zoom).toBeLessThan(4)
  expect(animated.viewport.minZoom).toBe(animated.viewport.zoom)
})
