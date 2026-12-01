import { expect, test } from '@playwright/test'

test('visual ownership paints the configured meter and releases a mounted edge overlay', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=portable-visuals--inspect-image-and-svg&viewMode=story'
  )
  const report = page.getByRole('status')
  const data = async () => JSON.parse((await report.textContent()) || '{}')
  const action = (name: string) => page.getByRole('button', { name }).click()
  await expect(report).toContainText('"status": "error"')
  expect((await data()).visualStatus.assetUrl).toContain('device.png')
  await action('Retry shared image')
  await expect(report).toContainText('"originClean": true')
  expect((await data()).received).toMatchObject({
    width: 32,
    height: 20,
    local: true
  })
  await action('Draw a logarithmic metric and badge')
  const appearance = (await data()).result
  expect(appearance.transform).toBe('log')
  expect(appearance.canvas).toEqual(appearance.paints.slice(0, 3))
  expect(appearance.omittedDecoratedNode).toBe(true)
  await action('Mount the live traffic label')
  await expect(page.getByText('Live link: link', { exact: true })).toBeVisible()
  await action('Remove the live traffic label')
  await expect(page.getByText('Live link: link', { exact: true })).toHaveCount(
    0
  )
  expect(await data()).toMatchObject({ overlayReleased: 1, layerAborted: 1 })
  await action('Release asset handles')
  expect(await data()).toMatchObject({ releases: 1, liveEntries: 0 })
})
