import { expect, test } from '@playwright/test'

test('region proposal releases captured geometry and expires at a new source revision', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=camera-region--bound-camera-and-pick&viewMode=story'
  )
  const report = page.getByRole('status')
  const read = async () => JSON.parse((await report.textContent()) || '{}')
  await page.getByRole('button', { name: 'Query left half' }).click()
  await expect(report).toContainText('"proposalId": 1')
  expect((await read()).previousSelection).toEqual(['store'])
  expect((await read()).hits.checks).toBeGreaterThan(0)
  await page
    .getByRole('button', { name: 'Retire a proposal on source change' })
    .click()
  await expect(report).toContainText('"operation": "retire selection"')
  expect(await read()).toMatchObject({
    proposal: { kind: 'region', proposalId: 2 },
    current: false,
    retainedGeometry: false,
    unchangedSelection: true,
    invalidated: expect.any(String)
  })
})
