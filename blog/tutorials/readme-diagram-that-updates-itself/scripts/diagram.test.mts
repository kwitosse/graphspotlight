import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawDiagram } from './diagram.mts'
import { readPackages } from './workspace.mts'

test('the order of the files does not change the picture', async () => {
  const packages = readPackages('.')
  const reversed = packages.toReversed().map((item) => ({
    ...item,
    dependencies: Object.fromEntries(
      Object.entries(item.dependencies ?? {}).reverse()
    )
  }))
  assert.deepEqual(await drawDiagram(reversed), await drawDiagram(packages))
})
