import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'

interface PublishedStory {
  id: string
  title: string
  kind: 'contract' | 'demo'
  links?: string[]
}
const { stories } = JSON.parse(
  readFileSync('dist/site/storybook/coverage.json', 'utf8')
) as {
  stories: PublishedStory[]
}

test('public navigation and search, direct links, reload and appearance', async ({
  page,
  baseURL
}) => {
  const external: string[] = []
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin === baseURL)
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/gallery/?section=react&feature=saved-views#examples')
  await expect(
    page.getByRole('link', { name: 'Storybook', exact: true }).first()
  ).toBeVisible()
  await page
    .getByRole('link', { name: 'Storybook', exact: true })
    .first()
    .click()
  const frame = page.frameLocator('#storybook-preview-iframe')
  const search = frame.getByRole('searchbox', {
    name: 'Search by task, feature or API'
  })
  await expect(search).toBeVisible()
  await search.fill('Kanten')
  await expect(frame.getByRole('link', { name: /Waterpipe/ })).toBeVisible()
  await search.fill('SVG')
  await expect(
    frame.getByRole('link', { name: /Network Topology/ })
  ).toBeVisible()
  await search.fill('Large graph')
  await expect(
    frame.getByRole('link', { name: /Medium|performance/i }).first()
  ).toBeVisible()
  await search.fill('shortestPath')
  await expect(
    frame.getByRole('link', { name: /shortest paths/ })
  ).toBeVisible()
  await frame.getByRole('link', { name: /shortest paths/ }).press('Enter')
  await expect(
    frame.getByRole('heading', { level: 1, name: /shortest paths/ })
  ).toBeVisible()
  await page.reload()
  await expect(
    frame.getByRole('heading', { level: 1, name: /shortest paths/ })
  ).toBeVisible()
  await frame.getByLabel('Appearance').selectOption('dark')
  await expect(frame.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await frame.getByLabel('Appearance').selectOption('light')
  await expect(frame.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'light'
  )
  await frame.getByRole('button', { name: 'Run contract' }).click()
  await expect(frame.locator('[data-result]')).toHaveAttribute(
    'data-result',
    'pass'
  )
  await frame.getByRole('button', { name: 'Reset result' }).click()
  await expect(frame.locator('[data-result]')).toHaveAttribute(
    'data-result',
    'idle'
  )
  await frame.getByRole('link', { name: 'Docs', exact: true }).click()
  await expect(page).toHaveURL('/docs/')
  expect(errors).toEqual([])
  expect(external).toEqual([])
})

const shardCount = 12
for (let shard = 0; shard < shardCount; shard++) {
  test(
    'load and run published stories batch ' + (shard + 1),
    async ({ page, request, baseURL }) => {
      test.setTimeout(180_000)
      const errors: string[] = []
      const broken: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('response', (response) => {
        if (response.status() >= 400)
          broken.push(response.status() + ' ' + response.url())
      })
      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === baseURL
          ? route.continue()
          : route.abort()
      )
      for (const story of stories.filter(
        (_row, index) => index % shardCount === shard
      )) {
        await test.step(story.id, async () => {
          await page.goto(
            '/storybook/iframe.html?id=' +
              encodeURIComponent(story.id) +
              '&viewMode=story'
          )
          await expect(
            page.getByRole('heading', {
              level: 1,
              name: story.title,
              exact: true
            })
          ).toBeVisible()
          if (story.kind === 'contract') {
            await page.getByRole('button', { name: 'Run contract' }).click()
            await expect(
              page.locator('[data-result]'),
              story.id
            ).toHaveAttribute('data-result', 'pass')
          } else {
            for (const link of story.links ?? []) {
              const url = new URL(link, baseURL + '/storybook/')
              expect(url.origin).toBe(baseURL)
              expect((await request.get(url.href)).status(), link).toBe(200)
            }
          }
        })
      }
      expect(broken).toEqual([])
      expect(errors).toEqual([])
    }
  )
}

test('real binding bundles mount in their Storybook frames', async ({
  page
}) => {
  for (const id of [
    'angular-basic',
    'svelte-basic',
    'vue-basic',
    'react-callbacks'
  ]) {
    const story = stories.find((row) => row.id.endsWith('--' + id))
    expect(story, id).toBeDefined()
    await page.goto(
      '/storybook/iframe.html?id=' + story?.id + '&viewMode=story'
    )
    await page.getByRole('button', { name: 'Run example' }).click()
    const example = page.frameLocator('iframe.catalog-frame')
    await expect(example.locator('canvas').first(), id).toBeVisible()
    await page.getByRole('button', { name: 'Reset example' }).click()
    await expect(example.locator('canvas').first(), id).toBeVisible()
  }
})
