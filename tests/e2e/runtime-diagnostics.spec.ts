import { expect, test } from '@playwright/test'

test('optional diagnostics reads existing state and bounds opt-in observations without changing the graph', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/exploration/')
  await page.getByText('Optional runtime diagnostics', { exact: true }).click()
  const read = page.getByRole('button', { name: 'Read scalar diagnostics' })
  const toggle = page.getByRole('button', {
    name: 'Record lifecycle wall intervals (optional)'
  })
  const output = page.locator('#diagnostics-output')
  const snapshot = async () => JSON.parse((await output.textContent())!)
  await read.click()
  const before = await snapshot()
  expect(before).toMatchObject({
    enabled: false,
    observedEvents: 0,
    state: {
      source: { nodeCount: 3, edgeCount: 2 },
      renderer: { status: 'inspected' }
    }
  })
  await read.click()
  expect((await snapshot()).state.source.version).toBe(
    before.state.source.version
  )
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Hide backend' }).click()
  await expect
    .poll(async () => {
      await read.click()
      return (await snapshot()).observedEvents
    })
    .toBeGreaterThan(0)
  const recorded = await snapshot()
  expect(recorded.entries.length).toBeLessThanOrEqual(16)
  expect(recorded.state.source.version).toBe(before.state.source.version)
  expect(recorded.state.view.nodeCount).toBe(2)
  await toggle.click()
  const stopped = (await snapshot()).observedEvents
  await page.getByRole('button', { name: 'Hide backend' }).click()
  await expect(
    page.getByRole('button', { name: 'Focus node API', exact: true })
  ).toBeEnabled()
  await read.click()
  expect((await snapshot()).observedEvents).toBe(stopped)
  expect((await snapshot()).state.view.nodeCount).toBe(3)
  expect(errors).toEqual([])
})
