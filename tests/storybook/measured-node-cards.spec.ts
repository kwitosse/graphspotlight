import { expect, test } from '@playwright/test'

test('measured cards remeasure content, retain fallback geometry and release it on disposal', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=measured-node-cards--measure-and-dispose&viewMode=story'
  )
  const report = page.getByRole('status')
  const cards = page.getByRole('group', { name: 'Measured service cards' })
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  const gatewayWidth = (value: {
    measurements: { id: string; width: number }[]
  }) => value.measurements.find(({ id }) => id === 'gateway')?.width ?? 0

  await expect(cards.getByText('Gateway', { exact: true })).toBeVisible()
  await action('Read measurements')
  await expect(report).toContainText('"action": "inspect"')
  const initial = await data()
  expect(initial).toMatchObject({
    mounted: 2,
    omittedFromBitmap: ['measured-service-cards']
  })
  expect(gatewayWidth(initial)).toBeGreaterThan(0)
  expect(initial.observerStarts).toBeGreaterThanOrEqual(2)
  await action('Change gateway title')
  await expect(cards.getByText('Public request gateway')).toBeVisible()
  await expect(report).toContainText('"action": "rename"')
  await action('Read measurements')
  await expect(report).toContainText('"action": "inspect"')
  expect(gatewayWidth(await data())).toBeGreaterThan(gatewayWidth(initial))
  expect((await data()).abortedEpochs).toBeGreaterThan(0)

  await action('Show Canvas fallback')
  await expect(report).toContainText('"action": "zoom out"')
  await expect(cards.locator('strong')).toHaveCount(0)
  expect(await data()).toMatchObject({ mounted: 0, cleanups: 2 })
  expect(gatewayWidth(await data())).toBeGreaterThan(0)
  await action('Zoom in to cards')
  await expect(cards.getByText('Public request gateway')).toBeVisible()
  await action('Remove HTML layer')
  await expect(report).toContainText('"action": "remove cards"')
  expect(await data()).toMatchObject({
    mounted: 0,
    measurements: [],
    clears: 2
  })
  expect((await data()).disconnects).toBeGreaterThanOrEqual(2)
  await expect(cards).toHaveCount(0)
  await action('Mount HTML layer')
  await expect(cards.getByText('Public request gateway')).toBeVisible()
})
