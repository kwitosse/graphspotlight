import { expect, test } from '@playwright/test'

test('group selection previews, commits and replays one move with pointer and keyboard', async ({
  page
}) => {
  await page.goto('/storybook/iframe.html?id=group-selection--assign-selection')
  const selectApi = page.getByRole('checkbox', { name: 'Select API' })
  const selectCache = page.getByRole('checkbox', { name: 'Select Cache' })
  const memberships = page.getByRole('table', { name: 'Current memberships' })
  const api = memberships
    .getByRole('row')
    .filter({ has: selectApi })
    .getByRole('cell')
  const cache = memberships
    .getByRole('row')
    .filter({ has: selectCache })
    .getByRole('cell')
  const status = page.getByRole('status')
  const prepare = page.getByRole('button', { name: 'Preview group move' })
  const confirm = page.getByRole('button', { name: 'Confirm group move' })
  const undo = page.getByRole('button', { name: 'Undo group move' })
  const redo = page.getByRole('button', { name: 'Redo group move' })
  const proposed = page.getByRole('list', { name: 'Proposed memberships' })
  const canvas = page
    .getByRole('group', { name: 'Source diagram' })
    .locator('canvas')

  await expect(canvas).toBeVisible()
  await selectApi.check()
  await selectCache.press('Space')
  await prepare.click()
  await expect(proposed.getByRole('listitem')).toHaveText([
    'API (ID 1): Ungrouped → Billing',
    'Cache (ID cache): Staging → Billing'
  ])
  await expect(api).toHaveText('Ungrouped')
  await expect(cache).toHaveText('Staging')
  await expect(undo).toBeDisabled()
  const bitmap = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await page.keyboard.press('Tab')
  await expect(confirm).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status).toHaveText('Group move recorded.')
  await expect(proposed).toBeHidden()
  await expect(api).toHaveText('Billing')
  await expect(cache).toHaveText('Billing')
  await expect(selectApi).toBeChecked()
  await expect(selectCache).toBeChecked()
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .toBe(bitmap)

  await page.getByRole('button', { name: 'Rename Audit from host' }).click()
  await undo.click()
  await expect(api).toHaveText('Ungrouped')
  await expect(cache).toHaveText('Staging')
  await expect(undo).toBeDisabled()
  await expect(
    page.getByRole('checkbox', { name: 'Select Audit (host update)' })
  ).toBeVisible()
  await redo.click()
  await expect(api).toHaveText('Billing')
  await expect(cache).toHaveText('Billing')
  await expect(redo).toBeDisabled()
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('details pre code')).toContainText(
    'createEditHistory'
  )
})

test('group selection cancels and refuses locked, cyclic or stale targets without partial edits', async ({
  page
}) => {
  await page.goto('/storybook/iframe.html?id=group-selection--assign-selection')
  const api = page.getByRole('checkbox', { name: 'Select API' })
  const cache = page.getByRole('checkbox', { name: 'Select Cache' })
  const platform = page.getByRole('checkbox', { name: 'Select Platform' })
  const prepare = page.getByRole('button', { name: 'Preview group move' })
  const confirm = page.getByRole('button', { name: 'Confirm group move' })
  const status = page.getByRole('status')
  const destination = page.getByRole('combobox', { name: 'Destination group' })
  const undo = page.getByRole('button', { name: 'Undo group move' })

  await api.check()
  await cache.check()
  await prepare.press('Enter')
  await confirm.press('Escape')
  await expect(status).toHaveText('Preview discarded.')
  await expect(prepare).toBeFocused()
  await expect(confirm).toBeDisabled()

  await destination.selectOption('secure')
  await prepare.click()
  await expect(status).toHaveText('A group on this path is locked.')
  await destination.selectOption('billing')
  await platform.check()
  await prepare.click()
  await expect(status).toContainText('A group cannot move inside itself')
  await platform.uncheck()

  await prepare.click()
  const hide = page.getByRole('checkbox', { name: 'Hide Cache in this view' })
  await hide.check()
  await expect(page.getByText('1 visible of 2 selected.')).toBeVisible()
  await confirm.click()
  await expect(status).toHaveText(
    'The graph or visibility changed. Prepare the move again.'
  )
  await hide.uncheck()
  await expect(cache).toBeChecked()
  await prepare.click()
  await page.getByRole('button', { name: 'Rename Audit from host' }).click()
  await confirm.click()
  await expect(status).toHaveText(
    'The graph or visibility changed. Prepare the move again.'
  )
  await expect(undo).toBeDisabled()
  await expect(
    page.getByRole('row').filter({ has: api }).getByRole('cell')
  ).toHaveText('Ungrouped')
  await expect(
    page.getByRole('row').filter({ has: cache }).getByRole('cell')
  ).toHaveText('Staging')
  await prepare.click()
  await confirm.click()
  await expect(status).toHaveText('Group move recorded.')
})
