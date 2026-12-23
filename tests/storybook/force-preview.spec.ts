import { expect, test } from '@playwright/test'

test('force simulation steps a real Worker, commits once and closes on timeout', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=force-preview--step-and-commit-worker&viewMode=story'
  )
  const report = page.locator('main pre[role="status"]')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await expect(report).toContainText('"action": "ready"')
  await action('Preview four ticks')
  await expect(report).toContainText('"action": "preview"')
  const preview = await data()
  expect(preview).toMatchObject({
    status: 'paused',
    initial: 0,
    progress: { sequence: 1, tick: 4 },
    openedHealthChannel: true,
    packets: [
      { type: 'init', sequence: 0 },
      { type: 'frame', sequence: 0 },
      { type: 'step', sequence: 1 },
      { type: 'frame', sequence: 1 }
    ]
  })
  expect(preview.events).toEqual([
    expect.objectContaining({
      type: 'simulation:started',
      runId: expect.any(Number)
    }),
    expect.objectContaining({ type: 'simulation:progress', sequence: 1 })
  ])
  expect(preview.sourceVersion).toBe(preview.canonicalVersion)
  expect(preview.nodes[1].position).not.toEqual(
    preview.previewPositions[1].position
  )
  expect(preview.nodes[0].position).toEqual(
    preview.previewPositions[0].position
  )
  expect(preview.nodes[2].position).toEqual(
    preview.previewPositions[2].position
  )

  await action('Advance four ticks')
  await expect(report).toContainText('"action": "step"')
  expect(await data()).toMatchObject({ progress: { sequence: 2, tick: 8 } })
  const before = await data()
  await action('Restart and advance')
  await expect(report).toContainText('"action": "reheat"')
  expect((await data()).progress.alpha).toBeGreaterThan(before.progress.alpha)
  await action('Resume for one frame')
  await expect(report).toContainText('"action": "resume"')
  expect(await data()).toMatchObject({
    status: 'paused',
    progress: { sequence: 4 }
  })
  await action('Commit preview')
  await expect(report).toContainText('"action": "commit"')
  const committed = await data()
  expect(committed).toMatchObject({
    result: {
      status: 'stopped',
      committed: true,
      appliedVersion: preview.canonicalVersion + 1
    },
    terminated: 1,
    releasedListeners: 3
  })
  expect(committed.events.at(-1)).toMatchObject({
    type: 'simulation:terminal',
    terminalStatus: 'stopped'
  })
  await action('Preview four ticks')
  await expect(report).toContainText('"action": "preview"')
  await action('Discard preview')
  await expect(report).toContainText('"action": "discard"')
  expect(await data()).toMatchObject({
    result: { status: 'cancelled', committed: false },
    canonicalVersion: committed.canonicalVersion,
    terminated: 2
  })
  await action('Test a missing worker reply')
  await expect(report).toContainText('Simulation Worker request timed out')
  expect(await data()).toMatchObject({
    result: { status: 'error', committed: false },
    terminated: 3,
    releasedListeners: 9,
    canonicalVersion: committed.canonicalVersion
  })
})
