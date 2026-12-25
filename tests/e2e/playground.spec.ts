import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard.js'

const path = '/playground/'
const graph = (page: Page) => page.locator('.graph')
const editor = (page: Page) => page.getByRole('textbox', { name: 'Your data' })

test.beforeEach(async ({ page, context, browserName }) => {
  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(page)
})

test('text becomes a graph and a broken line keeps the last one', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  await expect(graph(page)).toHaveAttribute('aria-label', /14 nodes/)

  await editor(page).fill('Web -> Orders: calls\nOrders -> Database')
  await expect(graph(page)).toHaveAttribute('aria-label', /3 nodes and 2 edges/)

  await editor(page).fill('{ "nodes": [')
  await expect(page.getByText('This is not valid JSON yet')).toBeVisible()
  await expect(graph(page)).toHaveAttribute('aria-label', /3 nodes and 2 edges/)

  await editor(page).fill('city,country,river\nBonn,Germany,Rhine')
  await page.getByLabel('From').selectOption('river')
  await expect(page.locator('.count')).toHaveText('2 nodes, 1 edge')

  await editor(page).fill('')
  await expect(page.locator('.count')).toHaveText('0 nodes, 0 edges')
  for (const name of ['Look', 'Code', 'Data'])
    await page.getByRole('tab', { name }).click()
  await editor(page).fill('Web -> Orders')
  await expect(page.locator('.count')).toHaveText('2 nodes, 1 edge')
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('colors the groups that the edges reveal', async ({ page }) => {
  await page.goto(path)
  await page.getByRole('button', { name: 'JSON', exact: true }).click()
  await page.getByRole('tab', { name: 'Look' }).click()
  await page.getByLabel('Color by').selectOption('Groups found in the graph')
  await page.getByLabel('Size by').selectOption('Shortest routes through it')
  const legend = page.getByRole('list', { name: 'Colors by Found group' })
  await expect(legend.getByRole('button')).toHaveText([
    'Around Clara',
    'Around Mayor Holm',
    'Around The keeper'
  ])
  await page.getByRole('tab', { name: 'Code' }).click()
  await expect(page.locator('.code-panel')).toContainText(
    "'Found group': 'Around Clara'"
  )
})

test('every example and arrangement works', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(path)
  for (const name of ['CSV', 'JSON', 'Mermaid', 'Graphviz', 'Text']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(
      page.getByRole('button', { name, exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
  }
  await page.getByRole('tab', { name: 'Look' }).click()
  for (const name of ['Free', 'Rings', 'Circle', 'Grid', 'Layers']) {
    const choice = page
      .getByRole('group', { name: 'Arrangement' })
      .getByRole('radio', { name })
    await choice.check({ force: true })
    await expect(choice).toBeChecked()
  }
  await page.getByLabel('Color by').selectOption('')
  await expect(page.locator('.legend')).toBeHidden()
  expect(errors).toEqual([])
})

test('a line and its item in the graph mark each other', async ({ page }) => {
  await page.goto(path)
  await editor(page).fill('a -> b\nb -> c\nb: Billing, team=Core')
  await expect(page.locator('.count')).toHaveText('3 nodes, 2 edges')
  await editor(page).press('Control+End')
  await editor(page).press('ArrowLeft')
  const details = page.getByRole('region', { name: 'Details' })
  await expect(details).toContainText('Billing')
  await expect(details).toContainText('Core')
  await details.getByRole('button', { name: 'c', exact: true }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('c')
  await expect(page.locator('.editor [data-kind="focus"]')).toHaveCount(1)
  await details.getByRole('button', { name: 'Close details' }).click()

  // The first click selects, although the list also takes the focus.
  await page.getByText('Search nodes and edges').click()
  await page.getByRole('radio', { name: 'Select node Billing' }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('Billing')
})

test('a shared link opens the same graph and says that it holds the data', async ({
  page,
  context
}) => {
  await page.goto(path)
  await editor(page).fill('Ärzte -> 図: "🦊"\n# secret note')
  await page.getByLabel('Title of the graph').fill('Shared one')
  await page.getByRole('button', { name: 'Share' }).click()
  const dialog = page.getByRole('dialog', { name: 'Share this graph' })
  await expect(dialog).toContainText('Your data is in the link.')
  await dialog.getByRole('button', { name: 'Copy link' }).click()
  await expect(dialog.getByRole('button', { name: 'Copied' })).toBeVisible()
  const link = await readClipboard(page)
  expect(new URL(link).search).toBe('')

  const other = await context.newPage()
  const requests: string[] = []
  other.on('request', (request) => requests.push(request.url()))
  await other.goto(link)
  await expect(editor(other)).toHaveValue('Ärzte -> 図: "🦊"\n# secret note')
  await expect(other.getByLabel('Title of the graph')).toHaveValue('Shared one')
  await expect(other.getByRole('status')).toContainText('came from a link')
  await editor(other).fill('x -> y')
  await expect.poll(() => new URL(other.url()).hash).toBe('')
  // A reload shows the edited version, not the one from the link.
  await other.reload()
  await expect(editor(other)).toHaveValue('x -> y')
  expect(
    requests.filter((url) => !url.startsWith(new URL(link).origin))
  ).toEqual([])
})

test('a file opens, an example can be undone and code is copied', async ({
  page
}) => {
  await page.goto(path)
  await page.locator('input[type="file"]').setInputFiles([
    {
      name: 'links.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('from,to\n1,2')
    },
    {
      name: 'people.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('id,name\n1,Ada\n2,Ben')
    }
  ])
  await expect(page.locator('.count')).toHaveText('2 nodes, 1 edge')
  await page.getByRole('button', { name: 'JSON', exact: true }).click()
  await expect(page.locator('.count')).toHaveText('14 nodes, 25 edges')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(editor(page)).toHaveValue(/Ada/)

  await page.getByRole('tab', { name: 'Code' }).click()
  await page.getByRole('radio', { name: 'Vue' }).check({ force: true })
  await page.getByRole('button', { name: 'Copy MyGraph.vue' }).click()
  await expect.poll(() => readClipboard(page)).toContain("label: 'Ada'")

  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download as PNG' }).click()
  const file = await saved
  expect(file.suggestedFilename()).toBe('links.png')
  expect((await readFile(await file.path())).length).toBeGreaterThan(1000)
})

test('it fits a phone in both directions and follows dark mode', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  for (const [width, height] of [
    [390, 760],
    [320, 568],
    [760, 360]
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto(path)
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'dark'
    )
    const box = (await graph(page).boundingBox())!
    expect(box.height).toBeGreaterThan(150)
    expect((await editor(page).boundingBox())!.height).toBeGreaterThan(80)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Hide the panel' }).click()
    await expect(editor(page)).toBeHidden()
    await expect
      .poll(
        async () =>
          (await graph(page).boundingBox())!.width *
          (await graph(page).boundingBox())!.height
      )
      .toBeGreaterThan(box.width * box.height)
  }
})

test('own data does not keep the name of the sample', async ({ page }) => {
  await page.goto(path)
  const title = page.getByRole('textbox', { name: 'Title of the graph' })
  await expect(title).toHaveValue('Online shop')
  await editor(page).fill('just a sentence')
  await expect(title).toHaveValue('')
  await expect(page.getByText('No connections yet.')).toBeVisible()
  await editor(page).fill('Web -> Orders')
  await expect(page.getByText('No connections yet.')).toHaveCount(0)
})
