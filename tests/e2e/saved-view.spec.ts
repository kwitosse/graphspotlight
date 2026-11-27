import { expect, test } from '@playwright/test'

test('saved view JSON, navigation and bookmarks restore real grouped Canvas views', async ({
  page
}) => {
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  await page.getByText('Saved views and navigation', { exact: true }).click()
  const back = page.getByRole('button', { name: 'Back', exact: true })
  const forward = page.getByRole('button', { name: 'Forward', exact: true })
  await expect(back).toBeDisabled()
  await expect(back).toHaveAccessibleDescription(
    'Back is unavailable: there is no earlier recorded view.'
  )
  await expect(forward).toBeDisabled()
  await expect(forward).toHaveAccessibleDescription(
    'Forward is unavailable: there is no later recorded view.'
  )
  await expect(page.locator('#history-back-help')).toBeVisible()
  await expect(page.locator('#history-forward-help')).toBeVisible()
  await page
    .getByRole('button', { name: 'Collapse organization', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await page
    .getByRole('button', { name: 'Save view JSON', exact: true })
    .click()
  const state = JSON.parse(
    await page.getByLabel('Saved view JSON', { exact: true }).inputValue()
  )
  expect(state.version).toBe(1)
  expect(state.grouping.collapsedGroupIds).toEqual(['organization'])
  await page.getByRole('button', { name: 'Frontend only', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '1')
  await page
    .getByRole('button', { name: 'Restore view JSON', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await expect(graph).toHaveAttribute('data-source-count', '4')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '1')
  await expect(forward).toBeEnabled()
  await expect(forward).toHaveAccessibleDescription(
    'Forward restores the later recorded view.'
  )
  await page.getByRole('button', { name: 'Forward', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await page.getByRole('button', { name: 'Bookmark view', exact: true }).click()
  await page.getByRole('button', { name: 'Expand groups', exact: true }).click()
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  await page
    .getByRole('button', { name: 'Recall bookmark', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  state.version = 99
  await page
    .getByLabel('Saved view JSON', { exact: true })
    .fill(JSON.stringify(state))
  await page
    .getByRole('button', { name: 'Restore view JSON', exact: true })
    .click()
  await expect(page.locator('#saved-view-status')).toContainText(
    'Saved view rejected'
  )
  await expect(forward).toBeDisabled()
  await expect(forward).toHaveAccessibleDescription(
    'Forward is unavailable: there is no later recorded view.'
  )
  await expect(graph).toHaveAttribute('data-visible-count', '2')
})

test('keyboard focus follows the available history action at both endpoints', async ({
  page
}) => {
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  await page.getByText('Saved views and navigation', { exact: true }).click()

  const back = page.getByRole('button', { name: 'Back', exact: true })
  const forward = page.getByRole('button', { name: 'Forward', exact: true })
  await page
    .getByRole('button', { name: 'Collapse organization', exact: true })
    .click()
  await expect(graph).toHaveAttribute('data-visible-count', '2')

  await back.focus()
  await page.keyboard.press('Enter')
  await expect(graph).toHaveAttribute('data-visible-count', '3')
  await expect(back).toBeDisabled()
  await expect(forward).toBeFocused()

  await page.keyboard.press('Enter')
  await expect(graph).toHaveAttribute('data-visible-count', '2')
  await expect(forward).toBeDisabled()
  await expect(back).toBeFocused()
  await expect(graph).toHaveAttribute('data-source-count', '4')
})
