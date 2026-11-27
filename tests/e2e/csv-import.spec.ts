import { expect, test, type Page } from '@playwright/test'

async function pixels(page: Page): Promise<string> {
  return page
    .locator('#graph canvas')
    .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
}
async function ready(page: Page): Promise<void> {
  await page.goto('/vanilla/csv-import/')
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  await expect
    .poll(() =>
      page.locator('#graph canvas').evaluate((canvas: HTMLCanvasElement) => {
        const context = canvas.getContext('2d')!
        const data = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        ).data
        let blue = 0
        for (let i = 0; i < data.length; i += 4)
          if (data[i] < 80 && data[i + 2] > 180 && data[i + 3] > 0) blue++
        return blue
      })
    )
    .toBeGreaterThan(100)
}

test('CSV import preserves the rendered graph on a multiline duplicate and applies valid edits', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await ready(page)
  const before = await pixels(page)
  const graph = page.locator('#graph')
  const version = await graph.getAttribute('data-version')
  await page
    .getByLabel('Node table', { exact: true })
    .fill(
      'id,label\napi,"API\nGateway"\nworker,Worker\napi,Duplicate\ndb,Database'
    )
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#issues')).toContainText('nodes line 5 (id)')
  await expect(page.locator('#status')).toContainText('Current graph retained')
  await expect(graph).toHaveAttribute('data-version', version!)
  await expect(graph).toHaveAttribute('data-node-ids', '["api","worker","db"]')
  expect(await pixels(page)).toBe(before)
  await page
    .getByLabel('Node table', { exact: true })
    .fill('id,label\napi,API\nworker,Worker\ndb,Database\ncache,Cache')
  await page
    .getByLabel('Edge table', { exact: true })
    .fill('source,target\napi,worker\nworker,db\napi,cache')
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 4 nodes and 3 edges.'
  )
  await expect(graph).toHaveAttribute(
    'data-node-ids',
    '["api","worker","db","cache"]'
  )
  await expect.poll(() => pixels(page)).not.toBe(before)
  expect(errors).toEqual([])
})

test('TSV mapping works at narrow viewport widths and keeps leading-zero IDs', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await ready(page)
  const before = await pixels(page)
  await page.getByLabel('Separator', { exact: true }).selectOption('tab')
  await page
    .getByLabel('Node table', { exact: true })
    .fill('service\tcaption\n001\tGateway\n002\tWorker')
  await page
    .getByLabel('Edge table', { exact: true })
    .fill('from\tto\n001\t002')
  await page.getByRole('button', { name: 'Read columns', exact: true }).click()
  await page
    .getByRole('combobox', { name: 'Node ID', exact: true })
    .selectOption('service')
  await page
    .getByRole('combobox', { name: 'Node label', exact: true })
    .selectOption('caption')
  await page
    .getByRole('combobox', { name: 'Edge source', exact: true })
    .selectOption('from')
  await page
    .getByRole('combobox', { name: 'Edge target', exact: true })
    .selectOption('to')
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 2 nodes and 1 edge.'
  )
  await expect(page.locator('#graph')).toHaveAttribute(
    'data-node-ids',
    '["001","002"]'
  )
  await expect.poll(() => pixels(page)).not.toBe(before)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
})

test('an optional direction column maps undirected edges and rejects unknown values', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await ready(page)
  await page
    .getByLabel('Edge table', { exact: true })
    .fill('source,target,mode\napi,worker,undirected\nworker,db,')
  await page.getByRole('button', { name: 'Read columns', exact: true }).click()
  const direction = page.getByRole('combobox', {
    name: 'Edge direction',
    exact: true
  })
  await expect(direction).toHaveAccessibleDescription(
    /blank cells stay directed/
  )
  await direction.selectOption('mode')
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  const graph = page.locator('#graph')
  const version = await graph.getAttribute('data-version')
  const before = await pixels(page)
  const saved = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Download graph', exact: true })
    .click()
  const file = await (await saved).path()
  const { readFile } = await import('node:fs/promises')
  const exported = JSON.parse(await readFile(file!, 'utf8')) as {
    edges: { source: string; target: string; directed?: boolean }[]
  }
  expect(
    exported.edges.map(({ source, target, directed }) => [
      source,
      target,
      directed ?? true
    ])
  ).toEqual([
    ['api', 'worker', false],
    ['worker', 'db', true]
  ])

  await page
    .getByLabel('Edge table', { exact: true })
    .fill('source,target,mode\napi,worker,sideways')
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#issues')).toContainText(
    'edges line 2 (mode): Direction "sideways" is not one of'
  )
  await expect(page.locator('#status')).toContainText('Current graph retained')
  await expect(graph).toHaveAttribute('data-version', version!)
  expect(await pixels(page)).toBe(before)
  expect(errors).toEqual([])
})

test('JSON direction mapping accepts booleans and the CSV vocabulary', async ({
  page
}) => {
  await ready(page)
  await page.getByLabel('Separator', { exact: true }).selectOption('json')
  await page.getByLabel('Graph JSON', { exact: true }).fill(
    JSON.stringify({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { source: 'a', target: 'b', twoWay: false },
        { source: 'b', target: 'c', twoWay: 'Undirected' }
      ]
    })
  )
  await page.getByRole('button', { name: 'Read columns', exact: true }).click()
  await page
    .getByRole('combobox', { name: 'Edge direction', exact: true })
    .selectOption('twoWay')
  await page.getByRole('button', { name: 'Import graph', exact: true }).click()
  await expect(page.locator('#status')).toHaveText(
    'Imported 3 nodes and 2 edges.'
  )
  const saved = page.waitForEvent('download')
  await page
    .getByRole('button', { name: 'Download graph', exact: true })
    .click()
  const { readFile } = await import('node:fs/promises')
  const exported = JSON.parse(
    await readFile((await (await saved).path())!, 'utf8')
  ) as { edges: { directed?: boolean }[] }
  expect(exported.edges.map((edge) => edge.directed ?? true)).toEqual([
    false,
    false
  ])
})
