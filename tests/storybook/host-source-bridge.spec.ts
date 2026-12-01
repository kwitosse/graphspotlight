import { expect, test } from '@playwright/test'

test('host-source-bridge publishes only an owned refresh after native capture', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=host-source-bridge--publish-latest-source&viewMode=story'
  )
  const surface = page.getByRole('region', { name: 'Custom input graph' })
  const report = page.getByRole('status')
  const read = async () => JSON.parse((await report.textContent()) || '{}')
  await expect(report).toContainText('"owner": "Platform"')
  const startDrag = async (focus: boolean) => {
    await surface.scrollIntoViewIfNeeded()
    const bounds = await surface.boundingBox()
    if (!bounds) throw new Error('Input surface is missing.')
    const { point } = await read()
    await page.mouse.move(bounds.x + point.x, bounds.y + point.y)
    await page.mouse.down()
    if (focus) await expect(surface).toBeFocused()
    else await expect(surface).not.toBeFocused()
    await page.mouse.move(bounds.x + point.x + 18, bounds.y + point.y + 10, {
      steps: 3
    })
  }
  await startDrag(true)
  await page.keyboard.press('u')
  await expect(report).toContainText('"updateResult": "deferred"')
  expect(await read()).toMatchObject({
    published: 0,
    owner: 'Platform',
    capture: true
  })
  const drop = (await read()).position
  await page.mouse.up()
  await expect.poll(async () => (await read()).owner).toBe('Platform r1')
  expect(await read()).toMatchObject({
    path: 'preserve input',
    published: 1,
    prepared: expect.any(Number),
    position: drop,
    compatibility: { edge: false, store: true, link: false },
    lifecycle: { phase: 'completed', owner: 'Platform' },
    capture: false
  })
  for (const invalidation of ['x', 'i']) {
    await startDrag(true)
    await page.keyboard.press('u')
    await expect(report).toContainText('"updateResult": "deferred"')
    await page.keyboard.press(invalidation)
    await page.mouse.up()
    await expect.poll(async () => (await read()).capture).toBe(false)
    expect(await read()).toMatchObject({ owner: 'Platform r1', published: 1 })
  }
  await startDrag(true)
  await page.keyboard.press('e')
  await page.mouse.up()
  await expect(report).toContainText(
    'The queued graph has no reachable service owner.'
  )
  expect(await read()).toMatchObject({ owner: 'Platform r1', published: 1 })

  await page.getByRole('button', { name: 'Replace full source' }).click()
  expect(await read()).toMatchObject({
    owner: 'Operations',
    published: 2,
    path: 'full replacement',
    position: { x: -65, y: 0 },
    compatibility: { edge: false, store: false, link: false }
  })
  await page
    .getByRole('checkbox', { name: 'Focus after accepted input' })
    .uncheck()
  await startDrag(false)
  await page.mouse.up()
  await page.getByRole('button', { name: 'Dispose source updates' }).click()
  expect(await read()).toMatchObject({
    updateResult: 'disposed',
    owner: 'Operations',
    published: 2
  })
})
