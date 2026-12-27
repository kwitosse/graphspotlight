import { expect, test } from '@playwright/test'

test('opens the view of a colleague and keeps strangers out', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=shared-view-link--open-a-colleagues-view&viewMode=story'
  )
  const click = (name: string) => page.getByRole('button', { name }).click()
  await click('Share the view of Ana')
  await expect(page.getByLabel('Link')).toHaveText(
    /^https:\/\/example\.com\/services#view=[0-9a-f-]{36}$/
  )
  await click('Open it as Ben')
  // The data team is filtered out and the group is closed.
  await expect(page.getByLabel('Visible')).toHaveText('Website, Fulfilment')
  await expect(page.getByLabel('Selected')).toHaveText('web, stock')
  await expect(page.getByRole('listitem')).toHaveText([
    'This version of the app has no filter "busy".'
  ])
  await click('Open it after Stock was removed')
  await expect(page.getByLabel('Selected')).toHaveText('web')
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await click('Open it without access')
  await expect(
    page.getByText('This view is not available.', { exact: true })
  ).toBeVisible()
  await expect(page.getByLabel('Visible')).toHaveText('')
  await expect(
    page.getByRole('region', { name: 'Services of Ben' }).locator('canvas')
  ).toHaveCount(0)
})
