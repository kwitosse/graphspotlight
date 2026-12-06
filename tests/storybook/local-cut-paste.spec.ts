import { expect, test } from '@playwright/test'

test('local cut paste previews the reserved IDs, cancels or transfers the source once', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=local-cut-paste--intake-to-review&viewMode=story'
  )
  const preview = page.getByRole('button', { name: 'Preview cut' })
  const confirm = page.getByRole('button', {
    name: 'Confirm paste into Review'
  })
  const source = page.getByText('Current nodes: scan, pack, archive', {
    exact: true
  })
  await preview.waitFor()
  // Storybook installs its own clipboard stub during startup. Guard actual
  // reads and writes for the full user workflow once the story is ready.
  await page.evaluate(() => {
    const unexpected = () => {
      document.documentElement.dataset.clipboardAccess = 'attempted'
      throw new Error('This local workflow has no system clipboard.')
    }
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        read: unexpected,
        readText: unexpected,
        write: unexpected,
        writeText: unexpected
      }
    })
  })
  await preview.click()
  await expect(source).toBeVisible()
  await expect(
    page
      .getByRole('list', { name: 'Proposed ID changes' })
      .getByRole('listitem')
  ).toHaveText([
    'scan → review/scan',
    'pack → review/pack',
    'route → review/route'
  ])
  await page.getByRole('button', { name: 'Cancel cut' }).click()
  await expect(source).toBeVisible()
  await expect(confirm).toBeDisabled()
  await preview.click()
  await confirm.click()
  await expect(page.getByRole('status')).toHaveText('Pasted into Review.')
  await expect(
    page.getByText('Current nodes: archive, review/scan, review/pack', {
      exact: true
    })
  ).toBeVisible()
  await expect(
    page.getByText('Current edges: review/route', { exact: true })
  ).toBeVisible()
  await expect(confirm).toBeDisabled()
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-clipboard-access',
    'attempted'
  )
})
