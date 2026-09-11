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
