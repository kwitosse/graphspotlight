import { expect, test, type Page } from '@playwright/test'

interface NodeEvidence {
  readonly id: string
  readonly position: { x: number; y: number } | null
}

async function readEvidence(page: Page) {
  return JSON.parse((await page.locator('#evidence').textContent())!) as {
    source: { nodes: NodeEvidence[] }
    view: { nodes: NodeEvidence[] }
    camera: { center: { x: number; y: number }; zoom: number }
    selection: string[]
    measurements: { id: string; width: number }[]
  }
}

test('keeps source authority while visible group cards expand, resize, filter and disappear', async ({
  page
}) => {
  await page.setViewportSize({ width: 1350, height: 900 })
  await page.goto('/vanilla/local-groups/index.html')
  const card = (label: string) =>
    page.locator('.group-card').filter({ hasText: label })
  const press = (name: string) =>
    page.getByRole('button', { name, exact: true }).click()
  const status = page.getByRole('status')
  const state = await readEvidence(page)
  const original = (id: string) =>
    state.source.nodes.find((node) => node.id === id)
  await press('Select Worker')
  await press('Open services')
  await expect(card('API · hard pin')).toBeVisible()
  await press('Open nested team')
  await expect(card('New nested member')).toBeVisible()
  await expect
    .poll(
      async () =>
        (await readEvidence(page)).source.nodes.find(
          (node) => node.id === 'new'
        )?.position
    )
    .toEqual({ x: expect.any(Number), y: expect.any(Number) })
  await press('Close services')
  await expect(card('API · hard pin')).toHaveCount(0)
  await press('Open services')
  await expect(card('API · hard pin')).toBeVisible()
  await press('Grow pinned API card')
  await expect(card('API · hard pin')).toHaveCSS('width', '330px')
  await expect
    .poll(
      async () =>
        (await readEvidence(page)).measurements.find((item) => item.id === 'a')
          ?.width
    )
    .toBeGreaterThan(300)
  await press('Oversized card conflict')
  await expect(status).toContainText(/conflict|limited/)
  await press('Filter nested member')
  await expect(card('New nested member')).toHaveCount(0)
  await press('Delete nested member')
  await press('Filter nested member')
  await expect(card('New nested member')).toHaveCount(0)
  await expect(page.locator('#graph canvas').first()).toBeVisible()

  const final = await readEvidence(page)
  expect(final.source.nodes.find((node) => node.id === 'a')?.position).toEqual(
    original('a')?.position
  )
  expect(
    final.source.nodes.find((node) => node.id === 'outside')?.position
  ).toEqual(original('outside')?.position)
  expect(final.source.nodes.find((node) => node.id === 'new')).toBeUndefined()
  expect(final.camera).toEqual(state.camera)
  expect(final.selection).toEqual(['b'])
})
