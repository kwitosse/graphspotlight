import { expect, test, type Locator } from '@playwright/test'

interface Point {
  readonly x: number
  readonly y: number
}

async function evidence(graph: Locator) {
  return JSON.parse((await graph.getAttribute('data-layout-state'))!) as {
    status: string
    camera: { center: Point; zoom: number }
    positions: { key: string; position: Point | null }[]
    shown: { key: string; position: Point }[]
  }
}

test('compares one basis, renders a preview, and keeps pins and camera across discard and apply', async ({
  page
}) => {
  await page.goto('/vanilla/layout-lab/index.html')
  const graph = page.locator('#graph')
  const anchor = page.getByLabel('Neighborhood anchor')
  await page.getByLabel('Hold anchor in place').check()
  await page.getByRole('button', { name: 'Load neighbors' }).click()
  await expect(page.getByRole('status')).toContainText('Three neighbors')
  const before = await evidence(graph)
  expect(before.positions.filter((node) => !node.position)).toHaveLength(3)

  const preview = page.getByRole('button', { name: 'Compare and preview' })
  await preview.click()
  await expect(page.getByRole('status')).toContainText(
    'Previewing Full relayout'
  )
  const comparison = page.getByRole('list', { name: 'Layout comparison' })
  const firstComparison = await comparison.innerText()
  expect(firstComparison).toContain('New nodes only: 3 new · 0.0 max drift')
  expect(firstComparison).toContain('Local neighborhood: 3 new')
  const full = await evidence(graph)
  expect(full.positions).toEqual(before.positions)
  expect(full.camera).toEqual(before.camera)
  expect(full.shown.map(({ key }) => key)).toContain('storage')
  expect(full.shown.map(({ key }) => key)).not.toContain('gateway')
  const canvas = graph.locator('canvas').first()
  const box = (await canvas.boundingBox())!
  const storage = full.shown.find((node) => node.key === 'storage')!.position
  await canvas.click({
    position: {
      x: box.width / 2 + storage.x * full.camera.zoom,
      y: box.height / 2 + storage.y * full.camera.zoom
    }
  })
  await expect(anchor).toHaveValue('storage')
  expect((await evidence(graph)).positions).toEqual(before.positions)
  await anchor.selectOption('gateway')

  const mode = page.getByLabel('Preview mode')
  await mode.selectOption('new')
  await preview.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText(
    'Previewing New nodes only'
  )
  expect(await comparison.innerText()).toEqual(firstComparison)
  expect((await evidence(graph)).shown.map(({ key }) => key).sort()).toEqual([
    'audit',
    'auth',
    'metrics'
  ])
  await page.getByRole('button', { name: 'Discard' }).click()
  expect(await evidence(graph)).toEqual(before)
  await preview.click()
  await expect(page.getByRole('status')).toContainText(
    'Previewing New nodes only'
  )
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Arrangement applied')
  const after = await evidence(graph)
  expect(after.camera).toEqual(before.camera)
  expect(after.positions.slice(0, 3)).toEqual(before.positions.slice(0, 3))
  expect(after.positions.every((node) => node.position)).toBe(true)
  await page.getByRole('button', { name: 'Fit graph' }).click()
  expect((await evidence(graph)).camera).not.toEqual(before.camera)
})

test('reports a measured local constraint conflict at narrow width', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/vanilla/layout-lab/index.html')
  const graph = page.locator('#graph')
  await page.getByLabel('Enlarge Cache card').check()
  await page.getByLabel('Local region').selectOption('24')
  await page.getByLabel('Preview mode').selectOption('local')
  const before = await evidence(graph)
  await page.getByRole('button', { name: 'Compare and preview' }).click()
  await expect(page.getByRole('status')).toContainText('Conflict')
  await expect(
    page.getByRole('list', { name: 'Layout comparison' })
  ).toContainText('New nodes only: No eligible nodes')
  await expect(
    page.getByRole('button', { name: 'Apply', exact: true })
  ).toBeDisabled()
  expect((await evidence(graph)).positions).toEqual(before.positions)
  expect((await evidence(graph)).camera).toEqual(before.camera)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
})

test('public Gateway arrangement reproduces the manual dependency expansion in a fresh session', async ({
  page,
  browser
}, testInfo) => {
  await page.goto('/vanilla/layout-lab/index.html')
  const initial = await evidence(page.locator('#graph'))
  await page.getByRole('button', { name: 'Load neighbors' }).click()
  await expect(page.locator('#status')).toContainText('Three neighbors')
  await page.getByLabel('Preview mode').selectOption('new')
  await page.getByRole('button', { name: 'Compare and preview' }).click()
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.locator('#status')).toContainText('Arrangement applied')
  await expect(page.locator('#selected-anchor')).toHaveText('Anchor: Gateway')
  const manual = await evidence(page.locator('#graph'))
  expect(manual.positions.slice(0, 3)).toEqual(initial.positions)
  expect(manual.camera).toEqual(initial.camera)

  const link = await page
    .getByRole('link', { name: 'Open or share the Gateway neighbors example' })
    .getAttribute('href')
  const fresh = await browser.newPage({ viewport: page.viewportSize()! })
  try {
    await fresh.goto(new URL(link!, page.url()).href)
    await expect(fresh.locator('#status')).toContainText('Arrangement applied')
    expect(await evidence(fresh.locator('#graph'))).toEqual(manual)
    await expect(fresh.locator('#selected-anchor')).toHaveText(
      'Anchor: Gateway'
    )
    await fresh
      .locator('main')
      .screenshot({ path: testInfo.outputPath('gateway-neighbors.png') })
  } finally {
    await fresh.close()
  }
})
