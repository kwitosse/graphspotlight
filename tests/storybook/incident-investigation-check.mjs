/* global document */
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'

export async function checkIncidentInvestigation(page, { touch = false } = {}) {
  await page.clock.install()
  const root = page.getByRole('article', {
    name: 'Harbor incident investigation'
  })
  const map = root.getByRole('region', { name: 'Incident map' })
  const timeline = root.getByRole('region', { name: 'Incident timeline' })
  const results = root.getByRole('region', { name: 'Incident results' })
  const selected = root.getByRole('status', { name: 'Incident selection' })
  const archiveStatus = root.getByRole('status', { name: 'Archive status' })
  const filter = root.getByRole('combobox', { name: 'UTC window' })
  const archive = root.getByRole('button', { name: 'Check archived log' })
  const active = (view) => view.getByRole('button', { pressed: true })
  const selectionChanges = () =>
    page.evaluate(() => globalThis.harborSelections)

  await expect(
    root.getByRole('heading', {
      level: 1,
      name: 'Trace an outage across map, time and log',
      exact: true
    })
  ).toBeVisible()
  await root.evaluate((article) => {
    globalThis.harborSelections = []
    article.ownerDocument.addEventListener(
      'incident-selection-change',
      (event) => {
        globalThis.harborSelections.push(event.detail)
      }
    )
  })

  const width = page.viewportSize().width
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth
    )
  )
  const mapBox = await map.boundingBox()
  const timeBox = await timeline.boundingBox()
  if (width <= 390) assert.ok(mapBox.y + mapBox.height <= timeBox.y)
  else assert.ok(mapBox.x + mapBox.width < timeBox.x)
  const mapButtons = await map.getByRole('button').all()
  const boxes = await Promise.all(
    mapButtons.map((button) => button.boundingBox())
  )
  for (const [index, box] of boxes.entries()) {
    // Firefox reports sizes with a small rounding error.
    assert.ok(box.width > 43.99 && box.height > 43.99)
    assert.ok(box.x >= 0 && box.x + box.width <= width)
    for (const other of boxes.slice(index + 1)) {
      assert.ok(
        box.x + box.width <= other.x ||
          other.x + other.width <= box.x ||
          box.y + box.height <= other.y ||
          other.y + other.height <= box.y,
        'map controls overlap'
      )
    }
  }

  if (touch) await map.getByRole('button', { name: 'Lock sensor' }).tap()
  else await map.getByRole('button', { name: 'Lock sensor' }).click()
  await expect(active(timeline)).toHaveText(/04:10 Lock sensor/)
  await expect(active(results)).toHaveText('Lock sensor')
  await timeline.getByRole('button', { name: /Bridge switch/ }).press('Enter')
  await expect(active(map)).toHaveAccessibleName('Bridge switch')
  await expect(active(results)).toHaveText('Bridge switch')
  await results.getByRole('button', { name: 'Quay uplink' }).press('Space')
  await expect(active(timeline)).toHaveText(/08:15 Quay uplink/)
  await expect(active(map)).toHaveAccessibleName('Quay uplink')
  await map.getByRole('button', { name: 'Quay uplink' }).click()
  const expected = [
    { id: 'lock', source: 'map' },
    { id: 'bridge', source: 'timeline' },
    { id: 'uplink', source: 'results' }
  ]
  assert.deepEqual(await selectionChanges(), expected)

  await filter.selectOption('1')
  await expect(selected).toHaveText(
    'Quay uplink remains selected outside this UTC window.'
  )
  await expect(root.getByRole('button', { pressed: true })).toHaveCount(0)
  await expect(
    timeline.getByRole('button', { name: /Ferry alert/ })
  ).toHaveCount(0)
  await archive.click()
  await page.clock.runFor(800)
  await filter.selectOption('2')
  await expect(active(map)).toHaveAccessibleName('Quay uplink')
  await expect(
    timeline.getByRole('button', { name: '07:00 Ferry alert' })
  ).toBeVisible()
  await archive.click()
  await page.clock.runFor(850)
  await expect(archiveStatus).toHaveText('Checking the local archive…')
  await expect(
    results.getByRole('button', { name: 'Channel beacon' })
  ).toHaveCount(0)
  await page.clock.runFor(850)
  await expect(
    results.getByRole('button', { name: 'Channel beacon' })
  ).toBeVisible()
  await expect(active(results)).toHaveText('Quay uplink')
  assert.deepEqual(await selectionChanges(), expected)

  await filter.selectOption('0')
  await expect(results.getByRole('button', { name: 'Pump relay' })).toHaveCount(
    0
  )
  await filter.selectOption('1')
  await archive.click()
  const bridge = timeline.getByRole('button', { name: '05:25 Bridge switch' })
  await bridge.press('Enter')
  await page.clock.runFor(1700)
  await expect(bridge).toBeFocused()
  await expect(active(results)).toHaveText('Bridge switch')
  await expect(results.getByRole('listitem')).toHaveText([
    'Lock sensor',
    'Bridge switch',
    'Pump relay'
  ])
  await expect(map.getByRole('button', { name: 'Pump relay' })).toBeVisible()
  await map.getByRole('button', { name: 'Pump relay' }).click()
  await expect(active(results)).toHaveText('Pump relay')
  await expect(active(timeline)).toHaveText(/06:10 Pump relay/)
  assert.deepEqual(await selectionChanges(), [
    ...expected,
    { id: 'bridge', source: 'timeline' },
    { id: 'relay', source: 'map' }
  ])
}
