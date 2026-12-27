import { expect, test, type Page } from '@playwright/test'

function evidence(page: Page) {
  return page
    .getByLabel('Location group evidence')
    .textContent()
    .then((text) => JSON.parse(text || '{}'))
}

/** The first paints can still clear the groups, so wait for one of them. */
async function groupWith(page: Page, member: string) {
  let group:
    | { id: string; members: string[]; point: { x: number; y: number } }
    | undefined
  await expect
    .poll(async () => {
      group = (await evidence(page)).clusters?.find(
        (cluster: { members: string[] }) => cluster.members.includes(member)
      )
      return group !== undefined
    })
    .toBe(true)
  return group!
}

test('geo-clusters: opens a map marker and chooses an exact source location by mouse and keyboard', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/storybook/iframe.html?id=geo-clusters--open-locations')
  const dock = await groupWith(page, 'dock-00'),
    list = page.getByRole('region', { name: 'Map location groups' }),
    map = page.getByLabel('Synthetic location map')
  expect(dock.members).toHaveLength(15)
  await map.click({ position: dock.point })
  await expect(list.getByRole('status')).toHaveText('Locations 1–12 of 15.')
  await expect(
    list.getByRole('button', { name: 'Select location "dock-00"' })
  ).toBeFocused()
  expect((await evidence(page)).selected).toEqual([])

  await list.getByRole('button', { name: 'Next page' }).click()
  await expect(list.getByRole('status')).toHaveText('Locations 13–15 of 15.')
  await list.getByRole('button', { name: 'Select location "dock-14"' }).click()
  await expect
    .poll(async () => (await evidence(page)).selected)
    .toEqual(['dock-14'])
  expect(await evidence(page)).toMatchObject({
    activation: {
      target: { type: 'node', nodeId: 'dock-14' },
      origin: 'companion'
    },
    locations: [
      {
        id: 'dock-14',
        position: { x: 420, y: 100 },
        data: { longitude: 168, latitude: -6 }
      }
    ],
    relationships: [
      { id: 'dock-link', source: 'dock-00', target: 'dock-14' },
      { id: 'relay-link', source: 'dock-14', target: 'relay' }
    ],
    sourceUnchanged: true,
    cameraCalls: 0
  })

  await page.getByLabel('Hide dock-14').check()
  await expect(
    list.getByRole('button', { name: /Open group of 14/ })
  ).toBeVisible()
  await expect(
    list.getByRole('button', { name: 'Select location "dock-14"' })
  ).toHaveCount(0)
  await expect
    .poll(async () => (await evidence(page)).clusters[0].members)
    .not.toContain('dock-14')
  expect((await evidence(page)).selected).toEqual(['dock-14'])
  expect((await evidence(page)).clusters[0].id).toBe(dock.id)

  await list.getByRole('button', { name: /Open group of 14/ }).focus()
  await page.keyboard.press('Enter')
  await expect(
    list.getByRole('button', { name: 'Select location "dock-00"' })
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(
    list.getByRole('button', { name: 'Select location "dock-01"' })
  ).toBeFocused()
  await page.keyboard.press('Space')
  await expect
    .poll(async () => (await evidence(page)).selected)
    .toEqual(['dock-01'])
  const accepted = await evidence(page)
  const frames = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
        )
    )
  await frames()
  const idle = await evidence(page)
  expect(idle.paintedFrames).toBeLessThanOrEqual(accepted.paintedFrames + 1)
  await frames()
  expect((await evidence(page)).paintedFrames).toBe(idle.paintedFrames)
  expect(idle.cameraCalls).toBe(0)

  await page.getByRole('button', { name: 'Remove map' }).click()
  await expect(map).toHaveCount(0)
  await expect(list).toHaveCount(0)
  expect(await evidence(page)).toEqual({
    status: 'disposed',
    hostListeners: 0,
    resources: {
      mapListeners: 0,
      engineListeners: 0,
      domListeners: 0,
      observers: 0,
      roots: 0,
      pendingFrames: 0
    }
  })
  await page.setViewportSize({ width: 1040, height: 740 })
  await page.getByLabel('Camera').selectOption('3.36')
  expect((await evidence(page)).status).toBe('disposed')
  expect(errors).toEqual([])
})

test('geo-clusters: uses the current dateline projection and holds membership through zoom jitter', async ({
  page
}) => {
  await page.goto('/storybook/iframe.html?id=geo-clusters--open-locations')
  const seam = async () =>
    (await evidence(page)).clusters?.find((cluster: { members: string[] }) =>
      cluster.members.includes('east-beacon')
    )
  await expect.poll(seam).toMatchObject({
    members: ['east-beacon', 'west-beacon'],
    anchor: { longitude: -180, latitude: 0 },
    point: { x: 360, y: 180 }
  })
  const initial = await groupWith(page, 'east-beacon'),
    camera = page.getByLabel('Camera'),
    map = page.getByLabel('Synthetic location map')
  await map.click({ position: initial.point })
  await expect(
    page.getByRole('button', { name: 'Select location "west-beacon"' })
  ).toBeVisible()

  for (const zoom of ['3.24', '3.26', '3.34', '3.26']) {
    await camera.selectOption(zoom)
    await expect
      .poll(seam)
      .toMatchObject({ id: initial.id, members: initial.members })
    await expect(
      page.getByRole('button', { name: 'Select location "west-beacon"' })
    ).toBeVisible()
  }
  await camera.selectOption('3.36')
  await expect.poll(seam).toBeUndefined()
  for (const zoom of ['3.26', '3.24', '3.26']) {
    await camera.selectOption(zoom)
    await expect.poll(seam).toBeUndefined()
  }
  await camera.selectOption('3.14')
  await expect
    .poll(seam)
    .toMatchObject({ id: initial.id, members: initial.members })
  await expect(
    page.getByRole('button', { name: 'Select location "west-beacon"' })
  ).toHaveCount(0)
  await camera.selectOption('greenwich')
  await expect.poll(seam).toBeUndefined()
  await camera.selectOption('3')
  await expect
    .poll(seam)
    .toMatchObject({ id: initial.id, members: initial.members })
  expect(await evidence(page)).toMatchObject({
    selected: [],
    cameraCalls: 0,
    sourceUnchanged: true
  })
})

test('geo-clusters: measures 25 local updates for the documented 1,024-location fixture', async ({
  page
}, info) => {
  const external: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4291/'))
      external.push(request.url())
  })
  await page.goto('/storybook/iframe.html?id=geo-clusters--measure-fixture')
  await expect.poll(async () => (await evidence(page)).status).toBe('ready')
  await page.getByRole('button', { name: 'Measure 1,024 locations' }).click()
  await expect
    .poll(async () => (await evidence(page)).measurement?.count)
    .toBe(25)
  const result = await evidence(page)
  expect(result.sourceUnchanged).toBe(true)
  expect(result.measurement).toMatchObject({
    nodes: 1024,
    edges: 1024,
    count: 25,
    width: 720,
    height: 360,
    pixelRatio: 1,
    clusters: 64,
    paintedFrames: 25,
    cameraCalls: 0
  })
  expect(result.measurement.p95Ms).toBeGreaterThanOrEqual(
    result.measurement.medianMs
  )
  expect(result.measurement.medianMs).toBeGreaterThan(0)
  expect(external).toEqual([])
  console.log(
    'Geo cluster fixture measurement',
    JSON.stringify(result.measurement)
  )
  await info.attach('geo-cluster-fixture', {
    body: JSON.stringify(result.measurement, null, 2),
    contentType: 'application/json'
  })
})
