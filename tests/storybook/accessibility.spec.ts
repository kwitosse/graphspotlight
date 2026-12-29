import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { firstPaint } from '../e2e/support/paint.js'

// The rules that axe-core can decide for WCAG 2.0 to 2.2, levels A and AA. The
// results are described in docs/concepts/wcag.md.
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const stories = {
  'item list': 'graph-item-list--use-the-keyboard',
  'controls and minimap': 'react-building-blocks--controls-and-minimap',
  groups: 'react-building-blocks--groups',
  timeline: 'react-building-blocks--timeline',
  'companion list': 'graph-companion--add-list-in-react',
  'search and filter': 'react-building-blocks--explore',
  table: 'react-building-blocks--table',
  changes: 'react-building-blocks--changes',
  analysis: 'react-building-blocks--analysis',
  'pattern search': 'react-building-blocks--find-pattern',
  notes: 'react-building-blocks--notes',
  'event timeline': 'react-building-blocks--event-timeline',
  'move button': 'react-building-blocks--move-without-dragging'
}
const open = async (page: Page, story: string) => {
  await page.goto(`/storybook/iframe.html?id=${story}&viewMode=story`)
  await expect(page.locator('canvas').first()).toBeVisible()
}
/** Tries again, because panels appear after the graph, and WebKit then reads old colors. */
const expectNoProblems = (page: Page) =>
  expect(async () => {
    await firstPaint(page)
    const { violations } = await new AxeBuilder({ page })
      .withTags(tags)
      .analyze()
    expect(
      violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])
    ).toEqual([])
  }).toPass({ timeout: 15_000 })

test('reaches and leaves every control with the keyboard', async ({ page }) => {
  await open(page, stories['controls and minimap'])
  const stops = [
    page.getByRole('listbox', { name: 'Nodes and edges' }),
    page.getByRole('button', { name: 'Zoom in' }),
    page.getByRole('button', { name: 'Zoom out' }),
    page.getByRole('button', { name: 'Show whole graph' }),
    page.getByRole('group', { name: /^Service overview navigation/ })
  ]
  // The minimap appears after the graph.
  await expect(stops.at(-1)!).toBeVisible()
  await stops[0]!.focus()
  for (const stop of stops) {
    await expect(stop).toBeFocused()
    await page.keyboard.press('Tab')
  }
  await expect(page.getByText('Copyable example')).toBeFocused()
})

for (const [name, story] of Object.entries(stories))
  for (const colorScheme of ['light', 'dark'] as const)
    test(`axe finds no WCAG A or AA problem: ${name} (${colorScheme})`, async ({
      page
    }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await open(page, story)
      await expectNoProblems(page)
    })

for (const colorScheme of ['light', 'dark'] as const)
  test(`axe finds no WCAG A or AA problem in open lists and panels (${colorScheme})`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await open(page, stories['search and filter'])
    const check = () => expectNoProblems(page)
    const search = page.locator('input[role=combobox]')
    await search.fill('a')
    await expect(
      page.getByRole('option', { name: /Accounts/ })
    ).not.toHaveCount(0)
    await check()
    await search.press('Enter')
    await expect(page.getByRole('button', { name: 'Close' })).toBeVisible()
    await check()
    await page.getByRole('button', { name: /filter/i }).click()
    await expect(page.getByRole('checkbox').first()).toBeVisible()
    await check()
    await page.keyboard.press('Escape')
    await page.getByRole('listbox', { name: 'Nodes and edges' }).focus()
    await page.keyboard.press('Shift+F10')
    await expect(page.getByRole('menu')).toBeVisible()
    await check()
  })
