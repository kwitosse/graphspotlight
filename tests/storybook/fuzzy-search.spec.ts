import { expect, test } from '@playwright/test'

test('fuzzy-search walks distinct matches by keyboard', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=fuzzy-search--find-by-label&viewMode=story'
  )
  const results = page.getByRole('region', { name: 'Graph items' })
  const search = page.getByRole('searchbox', {
    name: 'Search graph items'
  })
  const focus = page.getByLabel('Focused item ID')
  const buttons = results.getByRole('button')
  const ranked = [
    ['Mirror', 'node:gatway'],
    ['Health check', 'edge:gatway-route'],
    ['Gateway', 'node:east'],
    ['Gateway', 'node:west'],
    ['Gateway link', 'edge:primary'],
    ['Gateway link', 'edge:backup']
  ]

  await search.pressSequentially('gatway')
  await expect(search).toBeFocused()
  await expect(results.getByRole('status')).toContainText('6 matches')
  await expect(buttons).toHaveText(
    ranked.map(([label, key]) => `${label} (${key})`)
  )

  for (const [label, key] of ranked) {
    await page.keyboard.press('Tab')
    await expect(
      results.getByRole('button', { name: `${label} (${key})` })
    ).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(focus).toHaveText(key)
  }

  await search.fill('unknown')
  await expect(results.getByRole('status')).toContainText('0 matches')
  await search.clear()
  await expect(buttons).toHaveText([
    'Gateway (node:east)',
    'Gateway (node:west)',
    'Mirror (node:gatway)',
    'Health check (edge:gatway-route)',
    'Gateway link (edge:primary)',
    'Gateway link (edge:backup)'
  ])
})
