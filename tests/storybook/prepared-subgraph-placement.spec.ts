import { expect, test } from '@playwright/test'
import {
  checkPlacementKeyboard,
  checkPlacementPointer
} from './prepared-subgraph-placement-check.mjs'

const title = 'Insert a prepared group of nodes'
const id = 'prepared-subgraph-placement--place-relay-kit'
const story = '/storybook/iframe.html?id=' + id + '&viewMode=story'

test('prepared-subgraph-placement keeps drag-over and drop tentative until confirmation', async ({
  page,
  request
}) => {
  const index = await (await request.get('/storybook/index.json')).json()
  expect(index.entries[id].name).toBe('Insert a prepared group of nodes')
  const coverage = await (await request.get('/storybook/coverage.json')).json()
  expect(
    coverage.stories.find((story: { id: string }) => story.id === id)?.title
  ).toBe(title)
  await page.goto(story)
  await checkPlacementPointer(page)
})

test('prepared-subgraph-placement rejects occupied and stale snaps and restores keyboard focus', async ({
  page
}) => {
  await page.setViewportSize({ width: 375, height: 844 })
  await page.goto(story)
  await checkPlacementKeyboard(page)
})
