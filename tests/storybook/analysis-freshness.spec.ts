import { expect, test } from '@playwright/test'

test('analysis freshness compares hidden nodes, query limits and stale topology', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=analysis-freshness--investigate-dependencies&viewMode=story'
  )
  const report = page.getByRole('status')
  const run = async (mode: string) => {
    await page.getByLabel('Scenario').selectOption(mode)
    await page.getByRole('button', { name: 'Run dependency analysis' }).click()
    await expect(report).toContainText('"mode": "' + mode + '"')
    return JSON.parse((await report.textContent()) ?? '{}')
  }
  const visible = await run('visible')
  expect(visible).toMatchObject({
    investigation: {
      status: 'stale',
      staleReason: 'view',
      details: { totalWeight: 2 }
    },
    reduction: { removedEdgeIds: ['direct'] },
    hypothetical: { freshness: 'current', lost: ['audit'], rerouted: [] }
  })
  expect(visible.investigation.rows).toContainEqual(
    expect.objectContaining({
      origin: 'source',
      target: { type: 'node', nodeId: 'relay' }
    })
  )
  expect(visible.reduction.work).toBeGreaterThan(0)
  const source = await run('source')
  expect(source.investigation).toMatchObject({
    status: 'filtered',
    staleReason: null
  })
  const limited = await run('limited')
  expect(limited.query).toMatchObject({
    status: 'limited',
    message: expect.stringContaining('Result limit reached'),
    matches: []
  })
  const stale = await run('stale')
  expect(stale).toMatchObject({
    investigation: { status: 'stale', staleReason: 'source' },
    hypothetical: { freshness: 'stale' }
  })
})
