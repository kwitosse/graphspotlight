import { expect, test, type Page } from '@playwright/test'
import { firstPaint } from './support/paint.js'

const key = 'graphora:appearance:v1'

// Top-left canvas pixel: the renderer background outside any node.
async function canvasBackground(page: Page) {
  return page
    .locator('canvas')
    .first()
    .evaluate((canvas: HTMLCanvasElement) => [
      ...canvas.getContext('2d')!.getImageData(2, 2, 1, 1).data
    ])
}

const adaptive = [
  '/vanilla/quick-start/index.html',
  '/react/quick-start/index.html',
  '/vanilla/first-graph/index.html',
  '/react/first-graph/index.html',
  '/vanilla/network-topology/index.html'
]

for (const path of adaptive) {
  test(`${path} follows a dark system and switches back live`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(path)
    await firstPaint(page)
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'dark'
    )
    await expect.poll(() => canvasBackground(page)).toEqual([23, 29, 41, 255])
    const bar = page.locator('.example-introduction')
    await expect(bar).toHaveCSS('color', 'rgb(241, 245, 251)')

    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'light'
    )
    await expect
      .poll(() => canvasBackground(page))
      .not.toEqual([23, 29, 41, 255])
  })
}

test('an explicit site preference wins over the system on examples', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript((key) => localStorage.setItem(key, 'dark'), key)
  await page.goto('/vanilla/quick-start/index.html')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await expect.poll(() => canvasBackground(page)).toEqual([23, 29, 41, 255])
})

test('the quick start keeps its selected dependency across a scheme change', async ({
  page
}) => {
  await page.goto('/vanilla/quick-start/index.html')
  await page.getByRole('button', { name: 'Inspect Gateway → Orders' }).click()
  await expect(page.locator('#clicked')).toHaveText('Gateway → Orders')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => canvasBackground(page)).toEqual([23, 29, 41, 255])
  await expect(page.locator('#clicked')).toHaveText('Gateway → Orders')
  await expect(page.locator('canvas')).toHaveCount(1)
})

test('visual recipes start from the site mode and the local Theme previews it', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/vanilla/visual-recipes/index.html')
  await expect(page.getByLabel('Theme')).toHaveValue('dark')
  const introduction = page.locator('.example-introduction')
  const darkText = await introduction.evaluate(
    (node) => getComputedStyle(node).color
  )
  await page.getByLabel('Theme').selectOption('light')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'light'
  )
  await expect(introduction).not.toHaveCSS('color', darkText)
})

test('the pipeline demo switches its controls live without losing the graph', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/vanilla/elk-layout/index.html')
  const canvas = page.locator('#graph canvas').first()
  await expect(canvas).toBeVisible()
  const original = await canvas.elementHandle()
  for (const scheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      scheme
    )
    const ink = scheme === 'dark' ? 'rgb(241, 245, 251)' : 'rgb(16, 25, 50)'
    await expect(page.locator('.example-introduction')).toHaveCSS('color', ink)
    await expect(page.locator('#focus')).toHaveCSS('color', ink)
    expect(
      await canvas.evaluate(
        (current, previous) => current === previous,
        original
      )
    ).toBe(true)
  }
})

test('one appearance choice follows a visitor between demos and tools', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.emulateMedia({ colorScheme: 'light' })
  for (const path of [
    'vanilla/basic',
    'vanilla/elk-layout',
    'react/quick-start',
    'react/explorer',
    'vanilla/csv-import'
  ]) {
    await page.goto('/' + path + '/')
    await firstPaint(page)
    const bar = page.locator('.example-bar')
    await expect(
      bar.getByRole('link', { name: 'GraphSpotlight' })
    ).toHaveAttribute('href', '../../')
    const choice = bar.getByRole('combobox', { name: 'Appearance' })
    if (path === 'vanilla/basic') await choice.selectOption('dark')
    await expect(choice).toHaveValue('dark')
    await expect(bar).toHaveCSS('background-color', 'rgb(10, 16, 32)')
    await choice.selectOption('system')
    await expect(bar).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await choice.selectOption('dark')
    await expect
      .poll(() => page.evaluate((k) => localStorage.getItem(k), key))
      .toBe('dark')
  }
})

for (const path of [
  'angular/basic',
  'svelte/basic',
  'angular/building-blocks',
  'svelte/building-blocks',
  'vue/building-blocks',
  'angular/node-cards',
  'svelte/node-cards',
  'vue/node-cards',
  'vue/standalone-2-7',
  'vanilla/edge-editing'
]) {
  test(`guide example ${path} has mobile navigation and readable source`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 320, height: 844 })
    await page.goto('/' + path + '/')
    await firstPaint(page)
    const bar = page.locator('.example-bar')
    await expect(page.locator('canvas').first()).toBeVisible()
    await bar.getByLabel('Appearance').selectOption('dark')
    await expect(bar).toHaveCSS('background-color', 'rgb(10, 16, 32)')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(320)
    await bar.getByRole('button', { name: 'Menu' }).click()
    await bar.getByRole('link', { name: 'View source' }).click()
    await expect(page.locator('[data-raw-source]')).toBeVisible()
    await expect(page.getByLabel('Appearance')).toHaveValue('dark')
  })
}
