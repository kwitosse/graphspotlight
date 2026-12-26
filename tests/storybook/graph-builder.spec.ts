import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from '../e2e/support/clipboard.js'
import { build } from 'esbuild'

const story =
  '/storybook/iframe.html?id=graph-builder--build-your-look&viewMode=story'
const size = '{ width: 1000px !important; height: 600px !important }'

test.use({
  viewport: { width: 1280, height: 900 },
  contextOptions: { reducedMotion: 'reduce' },
  permissions: ({ browserName }, use) => use(clipboardPermissions(browserName))
})

/** The canvas once two looks at it are the same. */
async function picture(page: Page) {
  const canvas = page.locator('canvas').first()
  await expect(canvas).toBeVisible()
  let last = ''
  await expect
    .poll(async () => {
      const previous = last
      last = await canvas.evaluate((node: HTMLCanvasElement) =>
        node.toDataURL()
      )
      return last === previous
    })
    .toBe(true)
  return last
}

/** Starts a page of its own that contains nothing but the copied code. */
async function run(page: Page, code: string) {
  const { outputFiles } = await build({
    stdin: {
      contents:
        code +
        `
        import { createRoot } from 'react-dom/client'
        createRoot(document.getElementById('app')!).render(<TaskGraph />)`,
      loader: 'tsx',
      resolveDir: fileURLToPath(
        new URL('../../apps/storybook/src', import.meta.url)
      )
    },
    bundle: true,
    write: false,
    format: 'esm',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' }
  })
  await page.route('**/copied', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body:
        `<!doctype html><style>body { margin: 0 } #app ${size}</style>` +
        '<div id="app"></div><script type="module" src="/copied.js"></script>'
    })
  )
  await page.route('**/copied.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: outputFiles[0]!.text
    })
  )
  await page.goto('/copied')
}

for (const [layout, colors, nodes, lines] of [
  ['Mind map', 'Fjord, light', 'Card', 'Gradient'],
  ['Swimlanes', 'Ember, dark', 'Table', 'Progress'],
  ['Tree', 'Meadow, light', 'Plain circle', 'Plain line'],
  ['Clusters', 'Orchid, dark', 'Progress ring', 'Moving dashes'],
  ['Arcs', 'Graphite, light', 'Key figure', 'Road']
] as const)
  test(`the copied code draws the same picture: ${layout}`, async ({
    page,
    browserName
  }) => {
    await recordClipboardWrites(page)
    await page.goto(story)
    await page.addStyleTag({ content: `.example-stage .surface ${size}` })
    const choose = (name: string, label: string) =>
      page.getByRole('combobox', { name, exact: true }).selectOption({ label })
    // Another layout first, so that the graph starts with the size set above.
    await choose('Layout', 'Grid')
    await choose('Colors', colors)
    await choose('Nodes', nodes)
    await choose('Lines', lines)
    const grid = await picture(page)
    await choose('Layout', layout)
    await expect
      .poll(() =>
        page
          .locator('canvas')
          .first()
          .evaluate((node: HTMLCanvasElement) => node.toDataURL())
      )
      .not.toBe(grid)
    const shown = await picture(page)

    await page.getByRole('button', { name: 'Copy code' }).first().click()
    await expect(page.getByText('Copied.')).toBeVisible()
    await run(page, await readClipboard(page, browserName))
    expect((await picture(page)) === shown).toBe(true)
  })

test('the colors follow the page until someone picks some', async ({
  page
}) => {
  await page.goto(story)
  const colors = page.getByRole('combobox', { name: 'Colors', exact: true })
  const appearance = page.getByRole('combobox', { name: 'Appearance' })
  await appearance.selectOption('Dark')
  await expect(colors).toHaveValue('fjord-dark')
  await colors.selectOption('Ember, light')
  await appearance.selectOption('Light')
  await appearance.selectOption('Dark')
  await expect(colors).toHaveValue('ember-light')
})
