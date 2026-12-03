import { expect, test } from '@playwright/test'

test('fuzzy-search walks distinct matches by keyboard', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=fuzzy-search--find-by-label&viewMode=story'
  )
  const companion = page.getByRole('region', { name: 'Graph items' })
  const search = companion.getByRole('searchbox', {
    name: 'Search graph items'
  })
  const focus = page.getByLabel('Focused item ID')
  const nodes = companion.getByRole('list', { name: 'Nodes' })
  const edges = companion.getByRole('list', { name: 'Edges' })

  await search.pressSequentially('gatway')
  await expect(search).toBeFocused()
  await expect(companion.getByRole('status')).toContainText('5 matches')
  await expect(nodes.getByRole('button')).toHaveText([
    'Mirror',
    'Gateway',
    'Gateway'
  ])
  await expect(edges.getByRole('button')).toHaveText([
    'Gateway link',
    'Gateway link'
  ])

  for (const key of [
    'node:gatway',
    'node:east',
    'node:west',
    'edge:primary',
    'edge:backup'
  ]) {
    await page.keyboard.press('Tab')
    await expect(focus).toHaveText(key)
    await page.keyboard.press('Tab')
  }
  await page.keyboard.press('Space')
  const checkboxes = edges.getByRole('checkbox')
  await expect(checkboxes.nth(0)).not.toBeChecked()
  await expect(checkboxes.nth(1)).toBeChecked()
  await expect(companion.getByRole('status')).toContainText('1 selected')

  await search.fill('unknown')
  await expect(companion.getByRole('status')).toContainText('0 matches')
  await search.clear()
  await expect(nodes.getByRole('button')).toHaveText([
    'Gateway',
    'Gateway',
    'Mirror'
  ])
})
