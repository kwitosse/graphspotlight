import { expect, test } from '@playwright/test'

test('from-label sizes nodes by their text and exports them', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=fit-nodes-to-text--from-label&viewMode=story'
  )
  await expect(page.locator('canvas').first()).toBeVisible()
  const picture = page.getByRole('img', { name: 'Exported graph' })
  const exported = async () => {
    await page.getByRole('button', { name: 'Export SVG' }).click()
    await expect(picture).toBeVisible()
    return decodeURIComponent((await picture.getAttribute('src'))!)
  }
  // The first layout may still run.
  await expect.poll(exported).toContain('>Shop<')

  // The long name takes several lines and loses nothing.
  const complete = await exported()
  const texts = [...complete.matchAll(/<tspan[^>]*>([^<]*)</g)].map(
    ([, text]) => text
  )
  expect(texts.join(' ')).toContain(
    'General ledger of the holding company with all bookings since the merger'
  )
  expect(texts.join('')).toContain('東京データセンターの在庫管理システム')
  expect(complete).not.toContain('…')

  await page.getByLabel('One line only').check()
  await expect.poll(exported).toMatch(/>General ledger[^<]*…</)

  await page.getByLabel('Draw with WebGL').check()
  // A browser without WebGL hides that Canvas and draws on another one.
  await expect(page.locator('canvas:visible').first()).toBeVisible()
  await expect.poll(exported).toMatch(/>General ledger[^<]*…</)
})
