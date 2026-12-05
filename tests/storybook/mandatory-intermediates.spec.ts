import { expect, test, type Page } from '@playwright/test'

async function open(page: Page) {
  await page.goto(
    '/storybook/iframe.html?id=mandatory-intermediates--find-shared-transfer'
  )
  const canvas = page
    .getByRole('region', { name: 'Directed transfer graph' })
    .locator('canvas')
  await expect(canvas).toBeVisible()
  await page.getByText('Inspect graph state', { exact: true }).click()
  const read = async () =>
    JSON.parse(await page.getByLabel('Graph state').innerText()) as {
      positions: unknown[]
      highlighted: string[]
      edges: string[]
    }
  return {
    read,
    result: page.getByRole('status', {
      name: 'Mandatory intermediates result'
    }),
    items: page
      .getByRole('list', { name: 'Mandatory intermediate nodes' })
      .getByRole('listitem')
  }
}

test('mandatory-intermediates adds a bypass and resets without moving the stations', async ({
  page
}) => {
  const { read, result, items } = await open(page)
  await expect(result).toHaveText(
    '1 mandatory intermediate node in the visible graph.'
  )
  await expect(items).toHaveText(['Transfer hub'])
  const initial = await read()
  expect(initial.edges).toEqual(['S-A', 'S-B', 'A-G', 'B-G', 'G-T', 'T-S'])
  expect(initial.highlighted).toEqual(['G'])
  expect(initial.positions).toHaveLength(5)
  await page.getByRole('button', { name: 'Add bypass' }).click()
  await expect(result).toHaveText(
    'No mandatory intermediate nodes in the visible graph.'
  )
  await expect(items).toHaveCount(0)
  expect(await read()).toEqual({
    positions: initial.positions,
    edges: [...initial.edges, 'B-T'],
    highlighted: []
  })

  const start = page.getByRole('combobox', { name: 'Start', exact: true })
  const target = page.getByRole('combobox', { name: 'Target', exact: true })
  await start.selectOption('T')
  await expect(result).toHaveText('Choose two different endpoints.')
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(start).toHaveValue('S')
  await expect(target).toHaveValue('T')
  await expect(items).toHaveText(['Transfer hub'])
  expect(await read()).toEqual(initial)
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'analyzeMandatoryIntermediates'
  )
})

test('mandatory-intermediates invalidates visible answers and projects only visible source IDs', async ({
  page
}) => {
  const { read, result, items } = await open(page)
  const hide = page.getByRole('checkbox', { name: 'Hide transfer hub' })
  const run = page.getByRole('button', { name: 'Run analysis' })
  await expect(items).toHaveText(['Transfer hub'])
  await hide.check()
  await expect(result).toHaveText(
    'The graph changed. Run analysis to refresh this result.'
  )
  await expect(items).toHaveCount(0)
  expect((await read()).highlighted).toEqual([])
  await run.click()
  await expect(result).toHaveText('The target is unreachable from this start.')
  await hide.uncheck()
  await expect(result).toHaveText(
    'The graph changed. Run analysis to refresh this result.'
  )
  await run.click()
  await expect(items).toHaveText(['Transfer hub'])

  await page
    .getByRole('combobox', { name: 'Analyze', exact: true })
    .selectOption('source')
  await hide.check()
  await expect(result).toHaveText(
    '1 mandatory intermediate node in the source graph.'
  )
  await expect(items).toHaveText(['Transfer hub (hidden in the current view)'])
  expect((await read()).highlighted).toEqual([])
  await hide.uncheck()
  await expect(items).toHaveText(['Transfer hub'])
  expect((await read()).highlighted).toEqual(['G'])
})
