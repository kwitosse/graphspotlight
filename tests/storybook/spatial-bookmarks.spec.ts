import { expect, test } from '@playwright/test'

test('spatial bookmarks retain a camera across bindings and release Canvas resources', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=spatial-survey--inspect-depth-and-export&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await expect(report).toContainText('"action": "survey loaded"')
  expect((await data()).surface).toMatchObject({
    canvasAttached: true,
    rendererDisposed: false,
    sourceDisposed: false
  })
  await action('Focus upper backup')
  await page
    .getByRole('combobox', { name: 'Projection', exact: true })
    .selectOption('perspective')
  await action('Save camera bookmark')
  await expect(report).toContainText('"action": "saved camera bookmark"')
  expect((await data()).result.bytes).toBeGreaterThan(50)
  await page
    .getByRole('combobox', { name: 'Coordinates', exact: true })
    .selectOption('layers')
  await expect(report).toContainText('"action": "binding changed"')
  await page
    .getByRole('combobox', { name: 'Projection', exact: true })
    .selectOption('orthographic')
  await action('Restore camera bookmark')
  await expect(report).toContainText('"action": "restored camera bookmark"')
  expect(await data()).toMatchObject({
    binding: 'layers',
    selection: 'backup',
    result: {
      camera: true,
      selection: true,
      sceneKindChanged: true,
      projection: 'perspective'
    }
  })
  await expect(
    page.getByRole('combobox', { name: 'Projection', exact: true })
  ).toHaveValue('perspective')
  await action('Read malformed bookmark')
  expect((await data()).result).toMatchObject({ reason: 'invalid-json' })
  await action('Release projection')
  expect(await data()).toMatchObject({
    rendererDisposed: true,
    sourceDisposed: true,
    canvasAttached: false
  })
  await expect(page.locator('main canvas')).toHaveCount(0)
})
