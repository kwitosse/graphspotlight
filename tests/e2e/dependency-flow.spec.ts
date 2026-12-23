import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

interface FlowState {
  phase: string
  sourceVersion: number
  sourceNodeIds: string[]
  sourcePositions: { id: string; position: { x: number; y: number } }[]
  visibleNodeIds: string[]
  selectedNodeIds: string[]
  viewport: { center: { x: number; y: number }; zoom: number }
  groups: { collapsedGroupIds: string[] }
  semantic: { status: string }
  analysis: {
    edgeIds: string[]
    highlightedEdgeIds: string[]
    status: string
  } | null
  lastLoad: {
    status: string
    reason?: string
    dataCommitted: boolean
    phase?: string
  } | null
  bookmark: {
    camera: FlowState['viewport']
    grouping: FlowState['groups']
    interaction: { selectedNodeIds: string[] }
  } | null
  measurements: { width: number; height: number }[]
  disposed: boolean
}
const apiPattern = /\/dependency-api-[^/]+\.json\?/
const fixture = readFileSync(
  new URL('../../examples/shared/dependency-api.json', import.meta.url),
  'utf8'
)
async function state(page: Page): Promise<FlowState> {
  return JSON.parse(
    (await page.locator('#evidence').getAttribute('data-state'))!
  )
}
// `animating` lasts only until the next animation frame once a long task (a
// screenshot, layout, GC on a busy runner) has eaten the 320 ms budget, so
// sampling `data-state` can miss it. Record every published state instead and
// read the first one that reached the wanted phase.
async function recordPublishedStates(page: Page) {
  await page.addInitScript(() => {
    const published: string[] = []
    Object.assign(window, { __dependencyFlowStates: published })
    new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target as HTMLElement
        if (target.id === 'evidence' && target.dataset.state)
          published.push(target.dataset.state)
      }
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-state']
    })
  })
}
async function publishedStateCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { __dependencyFlowStates: string[] })
        .__dependencyFlowStates.length
  )
}
async function firstPublishedState(
  page: Page,
  phase: string,
  after: number
): Promise<FlowState> {
  const find = () =>
    page.evaluate(
      ({ phase, after }) =>
        (
          window as unknown as { __dependencyFlowStates: string[] }
        ).__dependencyFlowStates
          .slice(after)
          .find((entry) => JSON.parse(entry).phase === phase) ?? null,
      { phase, after }
    )
  await expect.poll(find, { timeout: 10000 }).not.toBeNull()
  return JSON.parse((await find())!)
}
async function load(page: Page, node: string) {
  await page
    .getByRole('combobox', { name: 'Service to load', exact: true })
    .selectOption(node)
  const before = await publishedStateCount(page)
  await page
    .getByRole('button', { name: 'Load more neighbors', exact: true })
    .click()
  // The previous load already left `phase: 'success'` behind; only a success
  // published after this click proves that this page committed.
  await firstPublishedState(page, 'success', before)
  await expect.poll(async () => (await state(page)).phase).toBe('success')
}
test.use({ reducedMotion: 'no-preference' })

for (const adapter of ['vanilla', 'react'] as const)
  for (const width of [1280, 390, 320]) {
    test(`${adapter} complete dependency journey at ${width}px preserves local pins and restores the canonical view`, async ({
      page
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 })
      const errors: string[] = [],
        requests: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('request', (request) => {
        if (apiPattern.test(request.url())) requests.push(request.url())
      })
      if (width < 400) {
        let first = true
        await page.route(apiPattern, (route) => {
          if (first) {
            first = false
            return route.fulfill({
              status: 503,
              body: 'temporarily unavailable'
            })
          }
          return route.continue()
        })
      }
      await recordPublishedStates(page)
      await page.goto(`/${adapter}/dependency-flow/`)
      await expect(page.locator('#evidence')).toHaveAttribute(
        'data-state',
        /sourceNodeIds/
      )
      const guide = page.locator('details.dependency-guide')
      const summary = guide.locator('summary')
      const nextAction = page.locator('#journey-guide .dependency-next-action')
      await expect(nextAction).toContainText('Search API gateway')
      await expect(guide).not.toHaveAttribute('open', '')
      await expect(page.locator('#cancel-loading')).toHaveAccessibleDescription(
        'Cancel: no neighbor request is running.'
      )
      await expect(page.locator('#retry-loading')).toHaveAccessibleDescription(
        'Retry: first a neighbor request must fail or be cancelled before committing source data.'
      )
      await expect(page.locator('#restore-view')).toHaveAccessibleDescription(
        'Restore: use Save view first.'
      )
      await expect(page.locator('#history-back')).toHaveAccessibleDescription(
        'Back: no earlier view checkpoint is available.'
      )
      const beforeHelp = await state(page)
      await summary.focus()
      await page.keyboard.press('Enter')
      await expect(guide).toHaveAttribute('open', '')
      expect(await state(page)).toEqual(beforeHelp)
      await page.keyboard.press('Enter')
      await expect(guide).not.toHaveAttribute('open', '')
      expect(await state(page)).toEqual(beforeHelp)
      if (width < 400)
        await testInfo.attach('native-journey-guide', {
          body: await page.screenshot({ fullPage: true }),
          contentType: 'image/png'
        })
      const search = page.getByRole('searchbox', {
        name: 'Search services and connections',
        exact: true
      })
      await search.fill('API gateway')
      const gateway = page.locator(
        '#source-items [data-graphora-item="node:gateway"]'
      )
      await gateway.getByRole('button').click()
      await gateway.getByRole('checkbox').check()
      await expect
        .poll(async () => (await state(page)).selectedNodeIds)
        .toEqual(['gateway'])
      const note = page.getByRole('textbox', {
        name: 'Private note for API gateway',
        exact: true
      })
      const beforeNote = await state(page)
      await note.fill('Investigate timeout budget')
      expect((await state(page)).sourceVersion).toBe(beforeNote.sourceVersion)
      expect((await state(page)).viewport).toEqual(beforeNote.viewport)
      const beforeRequest = await state(page)
      const initial = (await state(page)).sourcePositions
      let loadStarted = await publishedStateCount(page)
      await page
        .getByRole('button', { name: 'Load more neighbors', exact: true })
        .click()
      if (width < 400) {
        await expect.poll(async () => (await state(page)).phase).toBe('error')
        await expect(page.locator('#journey-status')).toHaveAttribute(
          'role',
          'alert'
        )
        await expect(page.locator('#journey-status')).toContainText('HTTP 503')
        await expect(nextAction).toContainText('Retry loading')
        await expect(page.locator('#retry-loading')).toBeEnabled()
        await expect(page.locator('#retry-loading-reason')).toBeHidden()
        await expect(
          page.locator('#cancel-loading')
        ).toHaveAccessibleDescription('Cancel: no neighbor request is running.')
        const failed = await state(page)
        expect(failed.lastLoad).toMatchObject({
          phase: 'transport',
          dataCommitted: false
        })
        expect(failed.sourceVersion).toBe(beforeRequest.sourceVersion)
        expect(failed.sourceNodeIds).toEqual(beforeRequest.sourceNodeIds)
        expect(failed.sourcePositions).toEqual(beforeRequest.sourcePositions)
        expect(failed.viewport).toEqual(beforeRequest.viewport)
        expect(failed.groups).toEqual(beforeRequest.groups)
        expect(failed.selectedNodeIds).toEqual(beforeRequest.selectedNodeIds)
        expect(failed.bookmark).toEqual(beforeRequest.bookmark)
        await testInfo.attach('native-503-recovery', {
          body: await page.screenshot({ fullPage: true }),
          contentType: 'image/png'
        })
        loadStarted = await publishedStateCount(page)
        await page
          .getByRole('button', {
            name: 'Retry loading',
            exact: true
          })
          .click()
      }
      const intermediate = await firstPublishedState(
        page,
        'animating',
        loadStarted
      )
      for (const position of initial)
        expect(
          intermediate.sourcePositions.find((node) => node.id === position.id)
            ?.position
        ).toEqual(position.position)
      await expect
        .poll(async () => (await state(page)).phase, { timeout: 10000 })
        .toBe('success')
      expect((await state(page)).sourceNodeIds).toContain('orders')
      if (width < 400) {
        expect(
          requests.slice(0, 2).map((url) => {
            const params = new URL(url).searchParams
            return { node: params.get('node'), cursor: params.get('cursor') }
          })
        ).toEqual([
          { node: 'gateway', cursor: '0' },
          { node: 'gateway', cursor: '0' }
        ])
        await expect(page.locator('#journey-status')).toHaveAttribute(
          'role',
          'status'
        )
        await expect(nextAction).toContainText('Choose a loaded service')
      }
      await load(page, 'gateway')
      expect((await state(page)).sourceNodeIds).toContain('queue')
      const pinned = (await state(page)).sourcePositions
      await load(page, 'orders')
      for (const position of pinned)
        expect(
          (await state(page)).sourcePositions.find(
            (node) => node.id === position.id
          )?.position
        ).toEqual(position.position)
      await load(page, 'ledger')
      await expect(guide).not.toHaveAttribute('open', '')
      await page
        .getByRole('button', {
          name: 'Find dependency cycles',
          exact: true
        })
        .click()
      await expect
        .poll(async () => (await state(page)).analysis?.edgeIds)
        .toEqual(['orders-payments', 'payments-ledger', 'ledger-orders'])
      expect((await state(page)).analysis!.highlightedEdgeIds).toEqual([
        'orders-payments',
        'payments-ledger',
        'ledger-orders'
      ])
      await expect(guide).not.toHaveAttribute('open', '')
      const afterAnalysis = await state(page)
      await summary.focus()
      await page.keyboard.press('Enter')
      await expect(nextAction).toContainText(
        'Read the exact source connections'
      )
      expect(await state(page)).toEqual(afterAnalysis)
      await expect(
        page.getByRole('list', {
          name: 'Dependency cycle results',
          exact: true
        })
      ).toContainText('exact edge ledger-orders')
      await search.fill('')
      await page
        .getByRole('button', { name: 'Group by teams', exact: true })
        .click()
      await page
        .getByRole('button', { name: 'Show overview', exact: true })
        .click()
      await expect
        .poll(async () => (await state(page)).groups.collapsedGroupIds.length)
        .toBeGreaterThan(0)
      expect((await state(page)).visibleNodeIds.length).toBeLessThan(
        (await state(page)).sourceNodeIds.length
      )
      await search.fill('Payments')
      await expect(
        page.locator('#source-items [data-graphora-item="node:payments"]')
      ).toContainText('Payments')
      await expect(
        page.locator(
          '#source-items [data-graphora-item="node:payments"] button'
        )
      ).toBeDisabled()
      await page.getByRole('button', { name: 'Save view', exact: true }).click()
      await expect
        .poll(async () => (await state(page)).bookmark !== null)
        .toBe(true)
      const saved = (await state(page)).bookmark!
      await expect(page.locator('#restore-view')).toBeEnabled()
      await expect(page.locator('#restore-view-reason')).toBeHidden()
      await expect(page.locator('#history-back')).toBeEnabled()
      await expect(page.locator('#history-back-reason')).toBeHidden()
      await page
        .getByRole('button', { name: 'Show details', exact: true })
        .click()
      await expect.poll(async () => (await state(page)).viewport.zoom).toBe(1)
      await page
        .getByRole('button', { name: 'Previous view', exact: true })
        .click()
      await expect
        .poll(async () => (await state(page)).viewport.zoom)
        .toBe(saved.camera.zoom)
      await page
        .getByRole('button', { name: 'Show details', exact: true })
        .click()
      await page
        .locator('#source-items [data-graphora-item="node:payments"] button')
        .click()
      await page
        .locator('#source-items [data-graphora-item="node:payments"]')
        .getByRole('checkbox')
        .check()
      await page
        .getByRole('button', {
          name: 'Restore saved view',
          exact: true
        })
        .click()
      await expect
        .poll(async () => (await state(page)).viewport.zoom)
        .toBe(saved.camera.zoom)
      expect((await state(page)).viewport.center).toEqual(saved.camera.center)
      expect((await state(page)).groups).toEqual(saved.grouping)
      expect((await state(page)).selectedNodeIds).toEqual(
        saved.interaction.selectedNodeIds
      )
      expect((await state(page)).semantic.status).toBe('suspended')
      await expect(nextAction).toContainText('Restore saved view')
      if (width < 400) {
        await summary.scrollIntoViewIfNeeded()
        await testInfo.attach('native-restored-view', {
          body: await page.screenshot({ fullPage: true }),
          contentType: 'image/png'
        })
      }
      expect(
        (await state(page)).measurements.every(
          (size) => size.width === 184 && size.height === 132
        )
      ).toBe(true)
      await expect(
        page.getByRole('group', {
          name: 'Dependency overview navigation',
          exact: true
        })
      ).toBeVisible()
      expect(
        requests.some(
          (url) =>
            new URL(url).searchParams.get('node') === 'gateway' &&
            new URL(url).searchParams.get('cursor') === '1'
        )
      ).toBe(true)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true)
      await page
        .getByRole('button', { name: 'Close the demo', exact: true })
        .click()
      await expect(page.locator('#evidence')).toHaveAttribute(
        'data-state',
        '{"disposed":true}'
      )
      await expect(guide).toHaveCount(0)
      await expect(
        page.locator('#source-items .graphora-companion')
      ).toHaveCount(0)
      await expect(page.locator('#minimap canvas')).toHaveCount(0)
      await expect(page.locator('.dependency-card')).toHaveCount(0)
      await expect(
        page.locator('#graph canvas, .dependency-graph canvas')
      ).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }

const delayedFetchScenarios = [
  { adapter: 'vanilla', mode: 'cancel' },
  { adapter: 'react', mode: 'cancel' },
  { adapter: 'vanilla', mode: 'stale' },
  { adapter: 'vanilla', mode: 'dispose' }
] as const
for (const { adapter, mode } of delayedFetchScenarios)
  test(`${adapter} delayed real fetch ${mode} never publishes a late page`, async ({
    page
  }) => {
    let release!: () => void,
      requests = 0
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(apiPattern, async (route) => {
      requests++
      await gate
      await route
        .fulfill({
          status: 200,
          contentType: 'application/json',
          body: fixture
        })
        .catch(() => {})
    })
    await page.goto(`/${adapter}/dependency-flow/`)
    const cancel = page.getByRole('button', {
      name: 'Cancel loading',
      exact: true
    })
    const edit = page.getByRole('button', {
      name: 'Edit the service while loading',
      exact: true
    })
    try {
      await page
        .getByRole('button', { name: 'Load more neighbors', exact: true })
        .press('Enter')
      await expect.poll(() => requests).toBe(1)
      await expect(page.locator('#load-neighbors')).toHaveAccessibleDescription(
        'Load: wait for the current neighbor request to finish or cancel it.'
      )
      await expect(page.locator('#retry-loading')).toHaveAccessibleDescription(
        'Retry: wait for the current neighbor request to finish or cancel it.'
      )
      await expect(cancel).toBeEnabled()
      await expect(cancel).toBeFocused()
      await expect(page.locator('#cancel-loading-reason')).toBeHidden()
      if (mode === 'cancel') await page.keyboard.press('Enter')
      if (mode === 'stale') await edit.press('Enter')
      if (mode === 'dispose')
        await page
          .getByRole('button', { name: 'Close the demo', exact: true })
          .click()
      if (mode !== 'dispose') {
        await expect
          .poll(async () => (await state(page)).phase)
          .toBe('cancelled')
        expect((await state(page)).lastLoad).toMatchObject({
          dataCommitted: false,
          reason: mode === 'stale' ? 'source-changed' : 'cancelled'
        })
        if (mode === 'stale') await expect(edit).toBeFocused()
        else
          await expect(
            page.getByRole('button', {
              name: 'Retry loading',
              exact: true
            })
          ).toBeFocused()
      }
    } finally {
      release()
    }
    await page.waitForTimeout(100)
    if (mode === 'dispose')
      await expect(page.locator('#evidence')).toHaveAttribute(
        'data-state',
        '{"disposed":true}'
      )
    else expect((await state(page)).sourceNodeIds).toEqual(['web', 'gateway'])
  })

test('a failed simulated API request retains its cursor and retries through the public loader', async ({
  page
}) => {
  let first = true
  let releaseRetry!: () => void
  const retryGate = new Promise<void>((resolve) => {
    releaseRetry = resolve
  })
  await page.route(apiPattern, async (route) => {
    if (first) {
      first = false
      return route.fulfill({ status: 503, body: 'temporarily unavailable' })
    }
    await retryGate
    return route.continue()
  })
  await page.goto('/react/dependency-flow/')
  const loadButton = page.getByRole('button', {
    name: 'Load more neighbors',
    exact: true
  })
  const retryButton = page.getByRole('button', {
    name: 'Retry loading',
    exact: true
  })
  const cancelButton = page.getByRole('button', {
    name: 'Cancel loading',
    exact: true
  })
  await loadButton.press('Enter')
  await expect.poll(async () => (await state(page)).phase).toBe('error')
  await expect(page.locator('#journey-status')).toHaveAttribute('role', 'alert')
  expect((await state(page)).lastLoad).toMatchObject({
    phase: 'transport',
    dataCommitted: false
  })
  await expect(retryButton).toBeFocused()
  try {
    await page.keyboard.press('Enter')
    await expect(cancelButton).toBeFocused()
  } finally {
    releaseRetry()
  }
  await expect
    .poll(async () => (await state(page)).phase, { timeout: 10000 })
    .toBe('success')
  await expect(loadButton).toBeFocused()
  expect((await state(page)).sourceNodeIds).toEqual([
    'web',
    'gateway',
    'orders'
  ])
})

test('cancelling committed local animation retains data/cursor and prevents a late positional commit', async ({
  page
}) => {
  // The 320 ms placement animation must still be running when Enter cancels
  // it. Under load a real-time window can close before the key arrives, so
  // the page runs on Playwright's clock: frames and timers only advance when
  // the test advances them, and nothing moves between seeing `animating`
  // and pressing Enter.
  await recordPublishedStates(page)
  await page.clock.install()
  await page.goto('/vanilla/dependency-flow/')
  await expect(page.locator('#evidence')).toHaveAttribute(
    'data-state',
    /sourceNodeIds/
  )
  await page.clock.pauseAt(Date.now() + 60_000)
  const loadButton = page.getByRole('button', {
    name: 'Load more neighbors',
    exact: true
  })
  const loadStarted = await publishedStateCount(page)
  await loadButton.press('Enter')
  await expect
    .poll(async () => {
      if ((await state(page)).phase !== 'animating') await page.clock.runFor(16)
      return (await state(page)).phase
    })
    .toBe('animating')
  const animating = await firstPublishedState(page, 'animating', loadStarted)
  expect((await state(page)).sourcePositions).toEqual(animating.sourcePositions)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await state(page)).phase).toBe('cancelled')
  const cancelled = await state(page)
  expect(cancelled.lastLoad).toMatchObject({
    status: 'cancelled',
    dataCommitted: true
  })
  expect(cancelled.sourceNodeIds).toContain('orders')
  await expect(page.locator('#retry-loading')).toHaveAccessibleDescription(
    'Retry: this result already committed source data; use Load more neighbors to continue.'
  )
  await expect(page.locator('#retry-loading-reason')).toBeVisible()
  await expect(loadButton).toBeEnabled()
  await expect(loadButton).toBeFocused()
  // Run well past the cancelled animation's end: no late frame may commit.
  await page.clock.runFor(1000)
  expect((await state(page)).sourcePositions).toEqual(cancelled.sourcePositions)
  expect((await state(page)).sourceVersion).toBe(cancelled.sourceVersion)
  await page.clock.resume()
  await load(page, 'gateway')
  expect((await state(page)).sourceNodeIds).toEqual([
    'web',
    'gateway',
    'orders',
    'queue'
  ])
})

test('service cards show their full title and connection count', async ({
  page
}) => {
  await page.goto('/vanilla/dependency-flow/')
  const cards = page.locator('.dependency-card')
  await expect(cards.first()).toBeVisible()
  const clipped = await cards.evaluateAll((elements) =>
    elements.flatMap((card) =>
      [card, ...card.querySelectorAll('strong, .graphora-node-card__meta')]
        .filter((part) => part.scrollHeight > part.clientHeight + 1)
        .map((part) => part.className)
    )
  )
  expect(clipped).toEqual([])
})
