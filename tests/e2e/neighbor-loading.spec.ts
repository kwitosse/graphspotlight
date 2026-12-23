import { expect, test } from '@playwright/test'

test('neighbor loading exposes error, retry and cancel while retaining the mounted graph', async ({
  page
}) => {
  await page.goto('/vanilla/data-roundtrip/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const canvas = page.locator('#graph canvas')
  await canvas.evaluate((element) =>
    element.setAttribute('data-original', 'true')
  )
  await page.getByLabel('Make the next request fail').check()
  await page
    .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    .click()
  await expect(page.locator('#neighbor-status')).toContainText(
    'Loading Gateway neighbors'
  )
  await expect(page.locator('#neighbor-status')).toContainText(
    'Demo transport failed'
  )
  await page
    .getByRole('button', { name: 'Retry neighbors', exact: true })
    .click()
  await expect(page.locator('#neighbor-status')).toContainText(
    'Loaded 1 new services'
  )
  await expect(canvas).toHaveAttribute('data-original', 'true')
  const before = await canvas.screenshot()
  await page
    .getByRole('button', { name: 'Load Gateway neighbors', exact: true })
    .click()
  await page
    .getByRole('button', { name: 'Cancel neighbors', exact: true })
    .click()
  await expect(page.locator('#neighbor-status')).toContainText(
    'Neighbor request cancelled'
  )
  expect((await canvas.screenshot()).equals(before)).toBe(true)
})

test('neighbor actions stay available only for their state and keep keyboard focus usable', async ({
  page
}) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.goto('/vanilla/data-roundtrip/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'))

  const load = page.getByRole('button', {
    name: 'Load Gateway neighbors',
    exact: true
  })
  const retry = page.getByRole('button', {
    name: 'Retry neighbors',
    exact: true
  })
  const cancel = page.getByRole('button', {
    name: 'Cancel neighbors',
    exact: true
  })
  const status = page.locator('#neighbor-status')
  const editor = page.getByLabel('Saved graph JSON')

  await expect(load).toBeEnabled()
  await expect(retry).toBeDisabled()
  await expect(cancel).toBeDisabled()
  await expect(retry).toHaveAccessibleDescription(/failed or cancelled request/)
  await expect(cancel).toHaveAccessibleDescription(/requires an active request/)

  await page.getByLabel('Make the next request fail').check()
  await load.focus()
  await page.keyboard.press('Enter')
  await expect(status).toContainText('Loading Gateway neighbors')
  await expect(load).toBeDisabled()
  await expect(retry).toBeDisabled()
  await expect(retry).toHaveAccessibleDescription(/wait for the active request/)
  await expect(cancel).toBeFocused()

  await page.clock.fastForward(700)
  await expect(status).toContainText('Demo transport failed')
  await expect(retry).toBeFocused()
  await expect(cancel).toBeDisabled()

  await page.keyboard.press('Enter')
  await expect(cancel).toBeFocused()
  await editor.focus()
  await page.clock.fastForward(700)
  await expect(status).toContainText('Loaded 1 new services')
  await expect(editor).toBeFocused()

  await load.focus()
  await page.keyboard.press('Enter')
  await expect(cancel).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(status).toContainText('Neighbor request cancelled')
  await expect(retry).toBeFocused()
  await expect(cancel).toBeDisabled()
  await page.keyboard.press('Enter')
  await page.clock.fastForward(700)
  await expect(status).toContainText('Loaded 0 new services')
  await expect(load).toBeFocused()
})
