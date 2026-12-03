import { expect, test } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=lazy-group-loading--load-on-demand&viewMode=story'

test('lazy-group-loading retries by keyboard, opens locally and copies the running recipe', async ({
  context,
  page
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(story)
  const graph = page.getByRole('region', { name: 'Billing dependency graph' })
  await expect(graph.locator('canvas').first()).toBeVisible()
  const status = page.getByRole('status').filter({ hasText: /billing/i })
  const readout = page
    .locator('details')
    .filter({ has: page.getByText('Graph state', { exact: true }) })
  const read = async () =>
    JSON.parse((await readout.locator('pre').textContent()) || '{}')
  const open = page.getByRole('button', { name: 'Open billing group' })
  const response = page.getByLabel('Next response')
  await page.getByText('Graph state', { exact: true }).click()
  const initial = await read()

  await response.selectOption('error')
  await open.dblclick()
  await expect(
    page.getByRole('progressbar', { name: 'Loading billing members' })
  ).toBeVisible()
  await expect(status).toContainText('The demo request failed. Requests: 1.')
  const retry = page.getByRole('button', { name: 'Retry billing group' })
  await expect(retry).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(open).toBeFocused()
  await expect(status).toContainText('Billing group is open. Requests: 2.')
  await expect(open).toBeFocused()

  const opened = await read()
  expect(opened).toMatchObject({
    camera: initial.camera,
    focusedNodeId: 'gateway'
  })
  expect(opened.sourceNodes).toEqual(
    expect.arrayContaining(initial.sourceNodes)
  )
  expect(opened.sourceNodes).toContainEqual({
    id: 'worker',
    position: { x: expect.any(Number), y: expect.any(Number) }
  })
  expect(opened.visibleNodes).toContain('worker')
  await page.getByRole('button', { name: 'Collapse billing group' }).click()
  await expect(status).toContainText('Billing group is collapsed.')
  expect((await read()).visibleNodes).toEqual(initial.visibleNodes)
  await open.click()
  await expect(status).toContainText('Billing group is open. Requests: 2.')
  expect(await read()).toEqual(opened)

  await page.getByText('Copyable example', { exact: true }).click()
  const code = await page.locator('details code').textContent()
  expect(code).toContain('export function LazyGroupExample()')
  expect(code).toContain('createNeighborLoader')
  expect(code).toContain('createLocalGroupLayoutController')
  await page.getByRole('button', { name: 'Copy code' }).click()
  await expect(
    page.getByRole('status').filter({ hasText: 'Copied.' })
  ).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code)
  expect(errors).toEqual([])
})

test('lazy-group-loading exposes empty, cancel, collapse and remove during loading', async ({
  page
}) => {
  await page.goto(story)
  const status = page.getByRole('status').filter({ hasText: /billing/i })
  const progress = page.getByRole('progressbar', {
    name: 'Loading billing members'
  })
  const open = page.getByRole('button', { name: 'Open billing group' })
  const retry = page.getByRole('button', { name: 'Retry billing group' })
  const readout = page
    .locator('details')
    .filter({ has: page.getByText('Graph state', { exact: true }) })
  const read = async () =>
    JSON.parse((await readout.locator('pre').textContent()) || '{}')
  await expect(status).toContainText('Requests: 0.')
  const initial = await read()
  await page.getByLabel('Next response').selectOption('empty')
  await open.click()
  await expect(status).toContainText(
    'No billing members were returned. Requests: 1.'
  )
  expect(await read()).toEqual({ ...initial, phase: 'empty', requests: 1 })

  await retry.click()
  await expect(progress).toBeVisible()
  await expect(status).toContainText('Requests: 2.')
  await page.getByRole('button', { name: 'Cancel load' }).click()
  await expect(status).toContainText('Billing load cancelled.')
  await expect(retry).toBeFocused()

  await retry.click()
  await expect(status).toContainText('Requests: 3.')
  await page.getByRole('button', { name: 'Collapse billing group' }).click()
  await expect(status).toContainText('Billing group is collapsed.')

  await open.click()
  await expect(status).toContainText('Requests: 4.')
  await page.getByRole('button', { name: 'Remove billing group' }).click()
  await expect(status).toContainText('Billing group removed.')
  await expect(progress).toBeHidden()
  await expect(open).toBeDisabled()
  await expect(status).toBeFocused()
  expect(await read()).toMatchObject({
    phase: 'removed',
    camera: initial.camera,
    focusedNodeId: 'gateway',
    sourceNodes: initial.sourceNodes.filter(
      ({ id }: { id: string }) => id !== 'billing-api'
    ),
    sourceEdges: ['gateway-reports'],
    visibleNodes: ['gateway', 'reports']
  })
})
