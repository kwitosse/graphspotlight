import { expect, test } from '@playwright/test'

test('layout presentation previews and restores canonical positions, then advances or cancels motion', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layout-presentation--layout-transaction&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await action('Preview grid')
  await expect(report).toContainText('"status": "preview"')
  expect((await data()).preview).toMatchObject({
    presentation: 'position-overlay',
    pickedPreviewNode: 'gateway',
    view: { id: 'service-dependencies' }
  })
  expect(await data()).toMatchObject({
    publications: 0,
    sourcePosition: { y: -47 }
  })

  await action('Apply preview')
  await expect(report).toContainText('"status": "applied"')
  expect(await data()).toMatchObject({
    publications: 1,
    sourcePosition: { y: 39 },
    details: { layoutName: 'grid', appliedNodeCount: 2, sharesFinished: true }
  })
  await action('Restore prior positions')
  await expect(report).toContainText('"status": "restored"')
  expect(await data()).toMatchObject({
    publications: 2,
    sourcePosition: { y: -47 }
  })

  await action('Preview grid')
  await expect(report).toContainText('"status": "preview"')
  await action('Discard preview')
  await expect(report).toContainText('"status": "discarded"')
  expect(await data()).toMatchObject({ publications: 2 })
  await action('Preview grid')
  await expect(report).toContainText('"status": "preview"')
  await action('Rename gateway')
  await expect(report).toContainText('"status": "stale"')
  await action('Try an outdated revision')
  await expect(report).toContainText('GraphLayoutOwnershipError')
  const invalid = (await data()).details
  expect(invalid.current).toBeGreaterThan(invalid.expected)

  await action('Animate a layout')
  await expect(report).toContainText('"action": "layout animation"')
  expect(await data()).toMatchObject({
    sourcePosition: { y: -47 },
    clock: { callbacks: 1 }
  })
  for (let step = 0; step < 4; step++) await action('Advance 25 ms')
  await expect(report).toContainText('"action": "completed"')
  expect(await data()).toMatchObject({
    sourcePosition: { y: 39 },
    clock: { callbacks: 0 }
  })
  await action('Animate the camera')
  await action('Advance 25 ms')
  expect(await data()).toMatchObject({ viewport: { zoom: 1.25 } })
  await action('Cancel animation')
  await expect(report).toContainText('"action": "cancelled"')
  expect(await data()).toMatchObject({ clock: { callbacks: 0, cancelled: 1 } })
  await action('Move with reduced motion')
  await expect(report).toContainText('"action": "completed"')
  expect(await data()).toMatchObject({
    viewport: { zoom: 2 },
    clock: { callbacks: 0 }
  })
})
