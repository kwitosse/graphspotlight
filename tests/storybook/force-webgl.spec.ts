import { expect, test } from '@playwright/test'

test('force WebGL reports the real platform backend and per-stage timings', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=force-fallback--gpu-node-budget&viewMode=story'
  )
  await page.getByLabel('Allow all three services').check()
  await page.getByRole('button', { name: 'Arrange services' }).click()
  const report = page.getByRole('status')
  await expect(report).toContainText('"name": "force-webgl"')
  const { observed, positions, lastReport, supportsAbort } = JSON.parse(
    (await report.textContent()) ?? '{}'
  )
  expect(supportsAbort).toBe(true)
  expect(positions).toHaveLength(3)
  expect(
    positions.every(
      ({ position }: { position: { x: number; y: number } }) =>
        Number.isFinite(position.x) && Number.isFinite(position.y)
    )
  ).toBe(true)
  expect(observed).toMatchObject({ nodeCount: 3, edgeCount: 2, iterations: 12 })
  expect(lastReport).toBe(observed.backend)
  expect(Object.values(observed.timings)).toHaveLength(5)
  expect(
    Object.values(observed.timings).every(
      (timing) => typeof timing === 'number' && timing >= 0
    )
  ).toBe(true)
  if (lastReport === 'webgl') {
    expect(observed.rendererReported).toBe(true)
    expect(observed.fallbackReason).toBeUndefined()
  } else {
    expect(observed.fallbackReason).toBeTruthy()
    expect(observed.rendererReported).toBe(false)
  }
})
