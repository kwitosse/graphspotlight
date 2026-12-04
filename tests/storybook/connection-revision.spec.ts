import { expect, test } from '@playwright/test'

test('connection revision rejects a busy gesture and stale plan, and cancels label editing', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=connection-workbench--verify-ports&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  await action('Try a concurrent connection')
  await expect(report).toContainText('"reason": "busy"')
  await action('Connect spare uplink to backup')
  await expect(report).toContainText('"committed": "create"')
  await action('Try deleting the protected link')
  await expect(report).toContainText(/read.?only/i)
  await action('Decline deleting the backup link')
  await expect(report).toContainText('"reason": "declined"')
  await action('Try a stale reconnection')
  await expect(report).toContainText('"rejected": "stale"')
  await action('Preview moving the backup link')
  await expect(report).toContainText('"allowed": true')
  await action('Show backup link endpoints')
  const beforePointer = JSON.parse((await report.textContent()) || '{}')
  const endpoint = beforePointer.endpoints.find(
    (handle: { edgeId: string; end: string }) =>
      handle.edgeId === 'backup-connection' && handle.end === 'target'
  )
  const port = beforePointer.ports.find(
    (handle: { nodeId: string; portId: string }) =>
      handle.nodeId === 'primary' && handle.portId === 'alternate'
  )
  const region = page.getByRole('region', {
    name: 'Editable network connections'
  })
  await region.scrollIntoViewIfNeeded()
  const bounds = await region.boundingBox()
  expect(endpoint && port && bounds).toBeTruthy()
  await page.mouse.move(
    bounds!.x + endpoint.point.x,
    bounds!.y + endpoint.point.y
  )
  await page.mouse.down()
  await page.mouse.move(bounds!.x + port.point.x, bounds!.y + port.point.y, {
    steps: 6
  })
  await page.mouse.up()
  await expect(report).toContainText('"status": "dragging"')
  await expect(report).toContainText('"status": "confirming"')
  await expect(report).toContainText('"committed": "reconnect"')
  await action('Rename backup')
  await expect(page.getByRole('textbox')).toBeVisible()
  await page.getByRole('textbox').fill('Uncommitted rename')
  await action('Cancel label edit')
  await expect(page.getByRole('textbox')).toHaveCount(0)
  await expect(report).toContainText('"cancelledLabel": true')
})

test('app-owned rectangle exposes four corners and accepts pointer and keyboard resizing', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=connection-workbench--verify-ports&viewMode=story'
  )
  const report = page.getByRole('status')
  await page
    .getByRole('button', { name: 'Select backup for diagram tools' })
    .click()
  const read = async () => JSON.parse((await report.textContent())!)
  const handles = (await read()).diagram
  expect(handles.map((h: { corner: string }) => h.corner).sort()).toEqual([
    'ne',
    'nw',
    'se',
    'sw'
  ])
  const { point } = handles.find((h: { corner: string }) => h.corner === 'se')
  const region = page.getByRole('region', {
    name: 'Editable network connections'
  })
  await region.scrollIntoViewIfNeeded()
  const box = (await region.boundingBox())!
  await page.mouse.move(box.x + point.x, box.y + point.y)
  await page.mouse.down()
  await page.mouse.move(box.x + point.x + 20, box.y + point.y + 10)
  await page.mouse.up()
  await expect
    .poll(async () => (await read()).backupSize.width)
    .toBeGreaterThan(80)
  const button = page.getByRole('button', { name: 'Resize backup to 120 × 60' })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect
    .poll(async () => (await read()).backupSize)
    .toEqual({ width: 120, height: 60 })
})

test('Alpha.2 opts into eight named handles and resizes through the delta control', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=connection-workbench--verify-ports&viewMode=story'
  )
  await page
    .getByRole('checkbox', { name: 'Use Alpha.2 rectangle handles' })
    .check()
  await page
    .getByRole('button', { name: 'Select backup for diagram tools' })
    .click()
  const report = page.getByRole('status')
  const read = async () => JSON.parse((await report.textContent()) ?? '{}')
  await expect
    .poll(async () =>
      (await read()).diagram?.map(
        (handle: { resizeHandle?: string }) => handle.resizeHandle
      )
    )
    .toEqual([
      'north-west',
      'north',
      'north-east',
      'east',
      'south-east',
      'south',
      'south-west',
      'west'
    ])
  await page.getByRole('button', { name: 'Resize backup to 120 × 60' }).click()
  await expect
    .poll(async () => (await read()).backupSize)
    .toEqual({ width: 120, height: 60 })
})
