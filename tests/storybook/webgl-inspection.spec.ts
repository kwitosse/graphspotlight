import { expect, test } from '@playwright/test'

test('WebGL inspection compares geometry and picking across backends and exports', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=webgl-inspection--inspect-surface&viewMode=story'
  )
  const report = page.getByRole('status')
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await expect(report).toContainText('"action": "draw"')
  const initial = await data()
  expect(initial).toMatchObject({
    node: 'api',
    nodeCount: 2
  })
  const matrix = page.getByRole('table', { name: 'Renderer feature matrix' })
  for (const [feature, canvas, webgl] of [
    [
      'Own node drawings, edge patterns and ready-made edge styles',
      'Native',
      'Native'
    ],
    ['Static labels', 'Native', 'Defined fallback'],
    ['Time-based label fading', 'Not offered', 'Not offered'],
    ['Node and edge selection styles', 'Native', 'Native'],
    ['Native color transitions', 'Native', 'Not offered']
  ]) {
    const cells = await matrix
      .getByRole('row')
      .filter({
        has: page.getByRole('rowheader', { name: feature, exact: true })
      })
      .getByRole('cell')
      .allTextContents()
    expect(cells.slice(0, 2)).toEqual([canvas, webgl])
  }
  await action('Select the gateway and its edge')
  expect(await data()).toMatchObject({
    action: 'select',
    backend: initial.backend,
    selection: { nodeFill: '#be185d', edgeStroke: '#0f766e' },
    node: 'api'
  })
  await action('Draw dashed edges')
  expect(await data()).toMatchObject({
    action: 'dash',
    unsupported: 'edge-dash',
    node: 'api',
    label: 'API gateway'
  })
  if (initial.backend === 'webgl')
    // Canvas paints dashes until the code for them has loaded.
    await expect(report).toContainText('"backend": "webgl"')

  await action('Resize render surface')
  expect((await data()).backend).toBe(initial.backend)
  expect((await data()).size).toEqual({
    width: initial.size.width - 36,
    height: initial.size.height - 24
  })
  await action('Capture PNG and SVG')
  expect(await data()).toMatchObject({
    image: { type: 'image/png' },
    svg: { type: 'image/svg+xml', empty: false }
  })
  const exported = await data()
  expect(exported.image.width).toBeGreaterThan(0)
  expect(exported.placementCount).toBeGreaterThan(0)
  expect(exported.label).toBe('API gateway')
  await action('Disable WebGL and draw')
  expect(await data()).toMatchObject({
    backend: 'canvas',
    frameFallback: 'webgl-unavailable'
  })
  await action('Detach renderer')
  expect(await data()).toMatchObject({
    childSurfaces: 0,
    exportError: expect.stringContaining('must be mounted')
  })
  await action('Draw solid edges')
  await expect(report).toContainText('"node": "api"')
  await expect(
    page
      .getByRole('region', { name: 'Renderer inspection graph' })
      .locator('canvas')
      .first()
  ).toBeAttached()
})
