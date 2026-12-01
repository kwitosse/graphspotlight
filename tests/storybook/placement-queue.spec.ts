import { expect, test } from '@playwright/test'

test('placement queue respects measured regions, abort, freshness and limits', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=placement-queue--place-within-budget&viewMode=story'
  )
  const report = page.getByRole('status')
  const run = async (mode: string) => {
    await page.getByRole('combobox', { name: 'Scenario' }).selectOption(mode)
    await page.getByRole('button', { name: 'Run placement queue' }).click()
    await expect(report).toContainText('"mode": "' + mode + '"')
    return JSON.parse((await report.textContent()) ?? '{}')
  }
  const placed = await run('place')
  expect(placed.result).toMatchObject({
    status: 'applied',
    addedCount: 1,
    movedCount: 1,
    addedNodeIds: ['worker'],
    movedNodeIds: ['worker']
  })
  expect(
    placed.historic.map(({ status }: { status: string }) => status)
  ).toContain('pending')
  expect(placed.observerErrors.length).toBeGreaterThan(0)
  expect(new Set(placed.observerErrors)).toEqual(
    new Set(['Example listener could not display its pending indicator.'])
  )
  expect(placed.positions[0].position).toEqual({ x: -60, y: 0 })
  expect(placed.positions[1].position).toEqual({ x: 115, y: 20 })
  const inserted = placed.positions[2].position
  expect(inserted.x).toBeGreaterThan(-45)
  expect(inserted.x).toBeLessThan(125)
  expect(inserted.y).toBeGreaterThan(55)
  expect(inserted.y).toBeLessThan(195)
  for (const [mode, status] of [
    ['cancel job', 'cancelled'],
    ['obsolete', 'stale'],
    ['limited', 'limited'],
    ['disabled', 'disabled']
  ]) {
    const stopped = await run(mode)
    expect(stopped.result.status).toBe(status)
    expect(stopped.positions[2].position).toBeNull()
    if (mode === 'disabled') {
      expect(stopped.after).toBe('idle')
      expect(stopped.rejected).toBe(
        'Layout update controller is disabled or disposed.'
      )
    }
  }
})
