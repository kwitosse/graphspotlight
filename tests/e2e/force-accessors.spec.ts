import { expect, test, type Page } from '@playwright/test'

async function painted(page: Page) {
  const surface = page.locator('#graph')
  const rows = await surface.evaluate((element) => {
    const nodes = JSON.parse((element as HTMLElement).dataset.canonical!) as {
      id: string
      canonical: { x: number; y: number }
      screen: { x: number; y: number }
      fill: string
    }[]
    const canvas = element.querySelector('canvas')!,
      context = canvas.getContext('2d')!,
      ratio = canvas.width / canvas.clientWidth
    return nodes.map((node) => ({
      ...node,
      actual: [
        ...context.getImageData(
          Math.round(node.screen.x * ratio),
          Math.round(node.screen.y * ratio),
          1,
          1
        ).data
      ].slice(0, 3),
      expected: node.fill
        .match(/[\da-f]{2}/gi)!
        .map((value) => parseInt(value, 16))
    }))
  })
  for (const row of rows)
    expect(row.actual, `Actual painted body ${row.id}`).toEqual(row.expected)
  return rows
}

test('default CPU and real Worker preserve the pre-accessor golden without changing the visible graph', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1280, height: 1100 })
  await page.goto('/vanilla/force-layout/')
  const surface = page.locator('#graph')
  await expect(surface).toHaveAttribute('data-source-version', /\d+/)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  )
  const before = await surface.getAttribute('data-canonical'),
    version = await surface.getAttribute('data-source-version')
  const image = await surface
    .locator('canvas')
    .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL())
  await page
    .getByRole('button', {
      name: 'Compare worker and main thread',
      exact: true
    })
    .click()
  await expect(surface).toHaveAttribute('data-default-parity', 'verified')
  expect(
    Number(await surface.getAttribute('data-default-max-error'))
  ).toBeLessThan(1e-8)
  await expect(surface).toHaveAttribute('data-canonical', before!)
  await expect(surface).toHaveAttribute('data-source-version', version!)
  expect(
    await surface
      .locator('canvas')
      .evaluate((canvas) => (canvas as HTMLCanvasElement).toDataURL())
  ).toBe(image)
  expect(
    JSON.parse((await surface.getAttribute('data-default-positions'))!)
  ).toHaveLength(7)
  expect(errors).toEqual([])
})

test('weighted CPU and real Worker agree from the same seed and preserve original edge IDs and painted picking', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1280, height: 1100 })
  await page.goto('/vanilla/force-layout/')
  const surface = page.locator('#graph')
  await expect(surface).toHaveAttribute('data-source-version', /\d+/)
  const original = await surface.getAttribute('data-canonical')
  await page
    .getByRole('button', {
      name: 'Weighted layout on the main thread',
      exact: true
    })
    .click()
  await expect(surface).toHaveAttribute('data-force-job', 'complete')
  await expect(surface).toHaveAttribute('data-force-backend', 'cpu')
  const cpu = await painted(page)
  expect(await surface.getAttribute('data-canonical')).not.toBe(original)
  const chosen = cpu.find((node) => node.id === 'auth')!,
    box = await surface.boundingBox()
  await page.mouse.click(box!.x + chosen.screen.x, box!.y + chosen.screen.y)
  await expect(surface).toHaveAttribute('data-picked', 'auth')
  await page
    .getByRole('button', { name: 'Weighted layout in a worker', exact: true })
    .click()
  await expect(surface).toHaveAttribute('data-force-backend', 'worker')
  await expect(surface).toHaveAttribute('data-force-job', 'complete')
  const worker = await painted(page)
  for (let index = 0; index < cpu.length; index++) {
    expect(worker[index].id).toBe(cpu[index].id)
    expect(worker[index].canonical.x).toBeCloseTo(cpu[index].canonical.x, 8)
    expect(worker[index].canonical.y).toBeCloseTo(cpu[index].canonical.y, 8)
  }
  const edges = JSON.parse(
    (await surface.getAttribute('data-force-edges'))!
  ) as { id: string; strength: number }[]
  expect(edges.map((edge) => edge.id)).toEqual([
    'gateway-auth',
    'gateway-orders',
    'gateway-search',
    'orders-billing',
    'orders-inventory',
    'billing-email',
    'inventory-email',
    'search-inventory'
  ])
  expect(edges.find((edge) => edge.id === 'gateway-auth')?.strength).toBe(0.85)
  expect(edges.find((edge) => edge.id === 'gateway-orders')?.strength).toBe(
    0.12
  )
  expect(errors).toEqual([])
})

for (const backend of ['CPU', 'Worker'])
  test(`weighted ${backend} session uses captured forces and preserves a fixed node through progress and commit`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/vanilla/force-layout/')
    const surface = page.locator('#graph')
    await expect(surface).toHaveAttribute('data-source-version', /\d+/)
    const version = Number(await surface.getAttribute('data-source-version')),
      gateway = JSON.parse(
        (await surface.getAttribute('data-canonical'))!
      ).find((node: { id: string }) => node.id === 'gateway').canonical
    await page
      .getByRole('button', {
        name:
          backend === 'CPU'
            ? 'Start weighted simulation'
            : 'Start weighted simulation in a worker',
        exact: true
      })
      .click()
    await expect
      .poll(async () =>
        Number(await surface.getAttribute('data-simulation-tick'))
      )
      .toBeGreaterThan(2)
    await expect(surface).toHaveAttribute(
      'data-source-version',
      String(version)
    )
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await expect(surface).toHaveAttribute('data-simulation', 'paused')
    await page
      .getByRole('button', { name: 'Stop and keep positions', exact: true })
      .click()
    await expect(surface).toHaveAttribute('data-committed', 'true')
    await expect(surface).toHaveAttribute(
      'data-source-version',
      String(version + 1)
    )
    const after = JSON.parse(
      (await surface.getAttribute('data-canonical'))!
    ).find((node: { id: string }) => node.id === 'gateway').canonical
    expect(after).toEqual(gateway)
    expect(errors).toEqual([])
  })
