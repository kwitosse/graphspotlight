import { expect, test } from '@playwright/test'

test('shared-corridors exposes the actual members and bounded fallback', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=shared-corridors--pick-bundled-traffic&viewMode=story'
  )
  const status = page.getByRole('status')
  const read = async () => JSON.parse((await status.textContent()) || '{}')
  await expect(status).toContainText('"status": "bundled"')
  const data = await read()
  expect(data.overview.individualEdgeKeys).toEqual(['local'])
  expect(data.overview.individualEdgeCount).toBe(1)
  expect(data.overview.individualKeysTruncated).toBe(false)
  expect(data.overview.bundles[0].directed).toBe(true)
  expect(data.picked).toBeNull()
  await page
    .getByRole('region', { name: 'Traffic corridors' })
    .locator('canvas')
    .first()
    .click({ position: data.corridorPoint })
  const picked = (await read()).picked
  expect(picked.distance).toBeLessThan(1)
  expect(picked.links).toContainEqual({
    id: 'north-east',
    key: 'north-east',
    sourceEdges: [{ id: 'north-east', key: 'north-east' }],
    sourceId: 'a',
    targetId: 'c',
    sourceKey: 'a',
    targetKey: 'c'
  })
  await page
    .getByRole('button', { name: 'Require four matching connections' })
    .click()
  expect((await read()).overview).toMatchObject({
    status: 'individual',
    individualEdgeCount: 4
  })
  await page
    .getByRole('button', { name: 'Limit to three source nodes' })
    .click()
  expect((await read()).overview).toMatchObject({
    status: 'individual',
    fallbackReason: 'node-budget',
    individualEdgeCount: 4
  })
})
