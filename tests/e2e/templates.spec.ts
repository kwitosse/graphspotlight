import { expect, test, type Page } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

const stage = (page: Page) => page.locator('.stage')
const open = async (page: Page, id: string) => {
  await page.goto(`/templates/#${id}`)
  await expect(stage(page).locator('canvas').first()).toBeVisible()
}

// One selection per template with the sentence that must follow.
const selections = [
  ['org-chart', 'Elif Kaya', 'Ines Moreau › Luis Ortega › Sara Lindqvist'],
  ['family-tree', 'Elin Boadu', '6 ancestors and 2 descendants'],
  ['network-plan', 'Data switch', 'If Data switch fails, 3 devices lose'],
  ['fraud-detection', 'Vera Moss', 'Vera Moss, risk 71, opened'],
  ['company-ownership', 'Lena Vogt', '100 % × 60 % × 55 % + 8 %'],
  ['database-schema', 'orders', 'orders points to customers and addresses']
] as const

for (const [id, name, answer] of selections)
  test(`${id} explains a selection made with the keyboard`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await open(page, id)
    const list = stage(page).getByRole('listbox')
    await list.focus()
    await page.keyboard.press('Home')
    // Walks through the items like a person with a keyboard.
    for (let step = 0; step < 40; step += 1) {
      const active = await list.getAttribute('aria-activedescendant')
      const text = await page.locator(`[id="${active}"]`).textContent()
      if (text?.startsWith(name) && !text.includes('→')) break
      await page.keyboard.press('ArrowDown')
    }
    await page.keyboard.press('Enter')
    await expect(stage(page).getByText(answer)).toBeVisible()
    expect(errors).toEqual([])
  })

test('a column shows what it is linked with', async ({ page }) => {
  await open(page, 'database-schema')
  const orders = stage(page)
    .locator('.database-schema-table')
    .filter({ has: page.getByText('orders', { exact: true }) })
  await orders.getByRole('button', { name: /^PK\s*id/ }).click()
  await expect(
    stage(page).getByText(
      'orders.id is linked with shipments.order_id, payments.order_id and order_items.order_id.'
    )
  ).toBeVisible()
  // The Escape key goes back to the references of the whole table.
  await orders.getByRole('button', { name: /^PK\s*id/ }).press('Escape')
  await expect(
    stage(page).getByText('orders points to customers and addresses')
  ).toBeVisible()
})

test('a search opens closed teams on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'org-chart')
  await expect(
    stage(page).getByRole('button', { name: 'Tariq Aziz' })
  ).toHaveAttribute('aria-expanded', 'false')
  await stage(page).getByLabel('Find a person').fill('Ravi Menon')
  await expect(
    stage(page).getByText('Ines Moreau › Tariq Aziz › Mei Tanaka › Ravi Menon')
  ).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
})

test('the page and the shadcn file give the same code', async ({
  page,
  context,
  browserName
}) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(page)
  await open(page, 'network-plan')
  await page.getByRole('button', { name: 'Copy network-plan.tsx' }).click()
  const response = await page.request.get('/templates/r/network-plan.json')
  const { files } = (await response.json()) as {
    files: { target: string; content: string }[]
  }
  expect(files.map(({ target }) => target)).toEqual([
    'components/network-plan/network-plan.tsx',
    'components/network-plan/network-plan.css',
    'components/network-plan/network-plan-data.ts'
  ])
  expect(await readClipboard(page, browserName)).toBe(files[0]!.content)
  await expect(page.getByText('/templates/r/network-plan.json')).toBeVisible()
})

test('the list for the shadcn directory names every template', async ({
  page
}) => {
  const response = await page.request.get('/templates/r/registry.json')
  const { items } = (await response.json()) as {
    items: { name: string; files: object[] }[]
  }
  expect(items).toHaveLength(6)
  for (const { name, files } of items) {
    // The directory refuses a list with the contents of files.
    for (const file of files) expect(file).not.toHaveProperty('content')
    const item = await page.request.get(`/templates/r/${name}.json`)
    expect(await item.json()).toMatchObject({ name, type: 'registry:block' })
  }
})

test('a phone shows the tab of the linked template', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'database-schema')
  await expect(
    page.getByRole('link', { name: 'Database schema' })
  ).toBeInViewport({ ratio: 0.95 })
})
