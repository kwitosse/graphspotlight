import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawDiagram } from './diagram.mts'
import type { Package } from './workspace.mts'

const packages: Package[] = [
  {
    name: '@shop/website',
    dependencies: { '@shop/ui': '1', '@shop/api': '1' }
  },
  { name: '@shop/api', dependencies: { '@shop/dates': '1' } },
  { name: '@shop/ui', dependencies: { '@shop/dates': '1' } },
  { name: '@admin/ui', dependencies: { '@shop/ui': '1', '@shop/api': '1' } },
  { name: '@shop/dates' }
]

test('the order of the files does not change the picture', async () => {
  const reversed = packages.toReversed().map((item) => ({
    ...item,
    dependencies: Object.fromEntries(
      Object.entries(item.dependencies ?? {}).reverse()
    )
  }))
  assert.deepEqual(await drawDiagram(reversed), await drawDiagram(packages))
})

test('packages with the same last part get their full name', async () => {
  const { light } = await drawDiagram(packages)
  for (const label of ['@shop/ui', '@admin/ui', 'dates']) {
    assert.ok(light.includes(`>${label}</text>`))
  }
})
