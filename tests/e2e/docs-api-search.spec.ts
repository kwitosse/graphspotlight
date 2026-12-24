import { expect, test } from '@playwright/test'
import { reloadInPage } from './support/history.js'

test('local search connects a public symbol to its task and exact API signature', async ({
  page
}) => {
  await page.goto('/docs/')
  const trigger = page.getByRole('button', { name: /search/i }).first()
  await trigger.click()
  const search = page.getByRole('searchbox')
  await search.fill('createSavedViewHistory')
  const result = page.locator(
    '.VPLocalSearchBox a[href*="api/tasks.html#createsavedviewhistory"]'
  )
  await expect(result).toHaveCount(1)
  // Keyboard selection exercises the existing VitePress search implementation.
  const index = Number(await result.getAttribute('data-index'))
  for (let step = 0; step < index; step++) await search.press('ArrowDown')
  await expect(result).toHaveClass(/selected/)
  await search.press('Enter')
  await expect(page).toHaveURL(
    /\/docs\/api\/tasks\.html#createsavedviewhistory/
  )
  const heading = page.locator('h2[id^="createsavedviewhistory"]')
  await expect(heading).toBeInViewport()
  const task = page
    .getByRole('link', {
      name: 'Task: Save and revisit an exploration',
      exact: true
    })
    .first()
  await task.click()
  await expect(page).toHaveURL(/\/docs\/concepts\/saved-views\.html$/)
  await expect(page.locator('.vp-doc h1')).toHaveText(
    'Save And Revisit An Exploration'
  )
  await page.goBack()
  const api = page.getByRole('link', {
    name: 'API: createSavedViewHistory',
    exact: true
  })
  await expect(api).toHaveAttribute(
    'href',
    '/docs/api/reference/functions/_graphspotlight_engine.createSavedViewHistory.html#createsavedviewhistory'
  )
  await api.click()
  await expect(page).toHaveURL(
    /_graphspotlight_engine\.createSavedViewHistory\.html#createsavedviewhistory$/
  )
  await expect(page.locator('#createsavedviewhistory')).toBeInViewport()
  // Direct URL and browser return retain a real destination, including fragment.
  await reloadInPage(page)
  await expect(page.locator('#createsavedviewhistory')).toBeVisible()
  await page.goBack()
  await expect(heading).toBeVisible()
})

test('local search handles no results, clearing, Escape and focus return', async ({
  page
}) => {
  await page.goto('/docs/api/tasks.html')
  const trigger = page.getByRole('button', { name: /search/i }).first()
  await trigger.click()
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('zzzzNoGraphoraSymbol742913')
  await expect(page.locator('.VPLocalSearchBox')).toContainText(
    'No results for'
  )
  await search.fill('')
  await expect(search).toHaveValue('')
  await search.press('Escape')
  await expect(search).toBeHidden()
  await expect(trigger).toBeFocused()
  await expect(page.locator('.vp-doc')).toContainText('try a shorter task')
  await trigger.press('Enter')
  await search.fill('createSavedViewHistory')
  await expect(
    page.locator(
      '.VPLocalSearchBox a[href*="api/tasks.html#createsavedviewhistory"]'
    )
  ).toBeVisible()
  await search.press('Escape')
  await expect(trigger).toBeFocused()
})

test('search shortcut returns to its current origin after an earlier result close', async ({
  page
}) => {
  await page.goto('/docs/api/tasks.html')
  await page
    .getByRole('button', { name: /search/i })
    .first()
    .click()
  const search = page.getByRole('searchbox')
  await search.fill('createSavedViewHistory')
  await page
    .locator(
      '.VPLocalSearchBox a[href*="api/tasks.html#createsavedviewhistory"]'
    )
    .click()
  await expect(search).toBeHidden()
  const origin = page
    .getByRole('link', {
      name: 'Task: Save and revisit an exploration',
      exact: true
    })
    .first()
  await origin.focus()
  await expect(origin).toBeFocused()
  await origin.press('Control+k')
  await expect(search).toBeFocused()
  await search.press('Escape')
  await expect(search).toBeHidden()
  await expect(origin).toBeFocused()
  await origin.press('/')
  await expect(search).toBeFocused()
  await search.press('Escape')
  await expect(search).toBeHidden()
  await expect(origin).toBeFocused()
})
