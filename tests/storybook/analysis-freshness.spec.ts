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
  expect(visible.comparisons).toEqual([
    expect.objectContaining({
      kind: 'k-shortest-paths',
      message: expect.stringContaining('2 loopless routes')
    }),
    expect.objectContaining({
      kind: 'maximum-flow',
      message: expect.stringContaining('Maximum flow 6')
    }),
    expect.objectContaining({
      kind: 'cycles',
      message: expect.stringContaining('No dependency cycles')
    }),
    expect.objectContaining({
      kind: 'critical-connections',
      message: expect.stringContaining('1 bridges')
    }),
    expect.objectContaining({
      kind: 'communities',
      nodeIds: expect.arrayContaining(['relay'])
    }),
    expect.objectContaining({
      kind: 'ranking',
      nodeIds: expect.arrayContaining(['store'])
    })
  ])
  expect(visible.compositeMatches).toHaveLength(3)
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
  const cycles = await run('cycles')
  expect(
    cycles.comparisons.find(({ kind }: { kind: string }) => kind === 'cycles')
  ).toMatchObject({
    message: expect.stringContaining(
      'Partial cycle evidence: per-component route limit reached'
    ),
    cycleEvidence: {
      componentLimitReached: true,
      workLimitReached: false,
      edgeVisits: 2,
      routes: [
        {
          componentIndex: 0,
          nodeIds: ['relay', 'store', 'relay'],
          edgeIds: ['commit', 'retry']
        }
      ]
    }
  })
  const budget = await run('cycle-budget')
  expect(
    budget.comparisons.find(({ kind }: { kind: string }) => kind === 'cycles')
  ).toMatchObject({
    message: expect.stringContaining(
      'Partial cycle evidence: edge visit budget reached'
    ),
    cycleEvidence: {
      componentLimitReached: false,
      workLimitReached: true,
      edgeVisits: 1,
      routes: []
    }
  })
  const stale = await run('stale')
  expect(stale).toMatchObject({
    investigation: { status: 'stale', staleReason: 'source' },
    hypothetical: { freshness: 'stale' }
  })
})
