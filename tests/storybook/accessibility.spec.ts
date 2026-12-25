import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// The rules that axe-core can decide for WCAG 2.0 to 2.2, levels A and AA. The
// results are described in docs/concepts/wcag.md.
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const stories = {
  'item list': 'graph-item-list--use-the-keyboard',
  'controls and minimap': 'react-building-blocks--controls-and-minimap',
  groups: 'react-building-blocks--groups',
  timeline: 'react-building-blocks--timeline',
  'companion list': 'graph-companion--add-list-in-react'
}
const open = async (page: Page, story: string) => {
  await page.goto(`/storybook/iframe.html?id=${story}&viewMode=story`)
  await expect(page.locator('canvas').first()).toBeVisible()
}

test('reaches and leaves every control with the keyboard', async ({ page }) => {
  await open(page, stories['controls and minimap'])
  const stops = [
    page.getByRole('listbox', { name: 'Nodes and edges' }),
    page.getByRole('button', { name: 'Zoom in' }),
    page.getByRole('button', { name: 'Zoom out' }),
    page.getByRole('button', { name: 'Show whole graph' }),
    page.getByRole('group', { name: /^Service overview navigation/ })
  ]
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
      const { violations } = await new AxeBuilder({ page })
        .withTags(tags)
        .analyze()
      expect(
        violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])
      ).toEqual([])
    })
