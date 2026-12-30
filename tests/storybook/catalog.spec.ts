import { readFileSync } from 'node:fs'
import { test, expect, type FrameLocator } from '@playwright/test'

interface PublishedStory {
  id: string
  title: string
  kind: 'contract' | 'demo' | 'recipe'
  links?: string[]
}
const interruptedImport =
  /^(TypeError: )?(error loading dynamically imported module|Importing a module script failed)|-worker-[\w-]+\.js due to access control checks\.$/
const { stories } = JSON.parse(
  readFileSync('dist/site/storybook/coverage.json', 'utf8')
) as {
  stories: PublishedStory[]
}

/** Phones keep the links behind a button. */
async function openMenu(frame: FrameLocator) {
  const menu = frame.getByRole('button', { name: 'Menu', exact: true })
  if (await menu.isVisible()) await menu.click()
}

test('public navigation and search, direct links, reload and appearance', async ({
  page,
  baseURL
}) => {
  const external: string[] = []
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin === baseURL)
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/gallery/?section=react&feature=saved-views#examples')
  await expect(
    page.getByRole('link', { name: 'Storybook', exact: true }).first()
  ).toBeVisible()
  await page
    .getByRole('link', { name: 'Storybook', exact: true })
    .first()
    .click()
  const frame = page.frameLocator('#storybook-preview-iframe')
  const search = frame.getByRole('searchbox', {
    name: 'Search examples by task or feature'
  })
  await expect(
    frame
      .getByRole('group', { name: 'Interactive service graph' })
      .locator('canvas')
  ).toBeVisible()
  await frame.getByRole('searchbox', { name: 'Find a service' }).fill('pay')
  await frame.getByRole('button', { name: 'Payments', exact: true }).focus()
  await frame
    .getByRole('button', { name: 'Payments', exact: true })
    .press('Enter')
  await expect(frame.getByText('Payments selected')).toBeVisible()
  await search.fill('Kanten')
  await expect(
    frame.getByRole('link', { name: 'Show link utilization' })
  ).toBeVisible()
  await search.fill('SVG')
  await expect(
    frame.getByRole('link', { name: 'Use SVG icons as nodes' })
  ).toBeVisible()
  await search.fill('Large graph')
  await expect(
    frame.getByRole('link', { name: 'Draw thousands of nodes with WebGL' })
  ).toBeVisible()
  await search.fill('WebGL fallback')
  await expect(
    frame
      .getByRole('region', { name: 'API playgrounds' })
      .getByRole('link')
      .first()
  ).toBeVisible()
  await search.fill('shortestPath')
  await frame.getByRole('link', { name: 'Browse public API exports' }).click()
  await expect(
    frame.getByRole('searchbox', { name: 'Public symbol or member' })
  ).toHaveValue('shortestPath')
  await expect(
    frame.getByRole('link', { name: /returns unweighted shortest paths/ })
  ).toBeVisible()
  await frame
    .getByRole('link', { name: /returns unweighted shortest paths/ })
    .first()
    .press('Enter')
  await expect(
    frame.getByRole('heading', {
      level: 1,
      name: /returns unweighted shortest paths/
    })
  ).toBeVisible()
  await page.reload()
  await expect(
    frame.getByRole('heading', {
      level: 1,
      name: /returns unweighted shortest paths/
    })
  ).toBeVisible()
  await frame.getByLabel('Appearance').selectOption('dark')
  await expect(frame.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await frame.getByLabel('Appearance').selectOption('light')
  await expect(frame.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'light'
  )
  await frame.getByRole('button', { name: 'Run contract' }).click()
  await expect(frame.locator('[data-result]')).toHaveAttribute(
    'data-result',
    'pass'
  )
  await frame.getByRole('button', { name: 'Reset result' }).click()
  await expect(frame.locator('[data-result]')).toHaveAttribute(
    'data-result',
    'idle'
  )
  await openMenu(frame)
  await frame.getByRole('link', { name: 'Storybook', exact: true }).click()
  await frame.getByRole('link', { name: 'Browse public API exports' }).click()
  await expect(
    frame.getByRole('heading', { name: 'Browse public exports' })
  ).toBeVisible()
  expect(errors).toEqual([])
  expect(external).toEqual([])
})

test('public navigation and search through the API index and docs links', async ({
  page,
  baseURL
}) => {
  const errors: string[] = []
  const external: string[] = []
  await page.route('**/*', async (route) => {
    if (new URL(route.request().url()).origin === baseURL)
      return route.continue()
    external.push(route.request().url())
    return route.abort()
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/storybook/?path=/story/api-index--browse-exports')
  const frame = page.frameLocator('#storybook-preview-iframe')
  await frame
    .getByRole('searchbox', { name: 'Public symbol or member' })
    .fill('createGraphStore')
  await expect(
    frame.getByText('createGraphStore', { exact: true })
  ).toBeVisible()
  await openMenu(frame)
  await frame.getByRole('link', { name: 'Docs', exact: true }).click()
  await expect(page).toHaveURL('/docs/')
  expect(errors).toEqual([])
  expect(external).toEqual([])
})

test('the sidebar shows the same name as each story heading', async ({
  request
}) => {
  const { entries } = await (await request.get('/storybook/index.json')).json()
  // The batches below check that every page heading equals the story title.
  const different = stories
    .filter((story) => story.kind !== 'contract' && entries[story.id])
    .map((story) => [story.id, entries[story.id].name, story.title])
    .filter(([, name, title]) => name !== title)
  expect(different).toEqual([])
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the selected sidebar entry stays readable under the pointer in ${colorScheme}`, async ({
    page
  }) => {
    await page.emulateMedia({ colorScheme })
    await page.goto('/storybook/')
    const entry = page.locator('.sidebar-item', { hasText: 'Choose a layout' })
    await entry.getByRole('link').first().click()
    await expect(entry).toHaveAttribute('data-selected', 'true')
    const background = () =>
      entry.evaluate((element) => getComputedStyle(element).backgroundColor)
    await page.mouse.move(900, 500)
    const calm = await background()
    await entry.hover()
    expect(await background()).toBe(calm)
    const text = await entry
      .getByRole('link')
      .first()
      .evaluate((element) => getComputedStyle(element).color)
    expect(text).not.toBe(calm)
  })
}

const shardCount = Math.ceil(stories.length / 42)
for (let shard = 0; shard < shardCount; shard++) {
  test(
    'load and run published stories batch ' + (shard + 1),
    async ({ page, request, baseURL }) => {
      test.setTimeout(180_000)
      const errors: string[] = []
      const broken: string[] = []
      page.on('pageerror', (error) => {
        // Firefox and WebKit report modules and workers that are still loading
        // when the next story opens. A file that is missing is in `broken`.
        if (!interruptedImport.test(error.message))
          errors.push(
            `${new URL(page.url()).searchParams.get('id')}: ${error.message}`
          )
      })
      page.on('response', (response) => {
        if (response.status() >= 400)
          broken.push(response.status() + ' ' + response.url())
      })
      // The browser blocks other hosts through its launch options. A route
      // here would turn off its cache and double the time of each story.
      for (const story of stories.filter(
        (_row, index) => index % shardCount === shard
      )) {
        await test.step(story.id, async () => {
          await page.goto(
            '/storybook/iframe.html?id=' +
              encodeURIComponent(story.id) +
              '&viewMode=story'
          )
          await expect(
            page.getByRole('heading', {
              level: 1,
              name: story.title,
              exact: true
            })
          ).toBeVisible()
          if (story.kind === 'contract') {
            await page.getByRole('button', { name: 'Run contract' }).click()
            const result = page.locator('[data-result]')
            await expect(result).toHaveAttribute(
              'data-result',
              /^(pass|error)$/
            )
            expect
              .soft(
                await result.getAttribute('data-result'),
                story.id + ' · ' + (await result.innerText())
              )
              .toBe('pass')
          } else {
            if (story.kind === 'demo') {
              if (story.id.endsWith('--vanilla-waterpipe')) {
                await expect(
                  page
                    .getByRole('group', { name: 'Interactive Waterpipe graph' })
                    .locator('canvas')
                ).toBeVisible()
              } else {
                const example = page.frameLocator('iframe.catalog-frame')
                await expect(example.locator('body')).toBeVisible()
                await expect(example.locator('body')).not.toBeEmpty()
              }
            }
            for (const link of story.links ?? []) {
              const url = new URL(link, baseURL + '/storybook/')
              expect(url.origin).toBe(baseURL)
              expect((await request.get(url.href)).status(), link).toBe(200)
            }
          }
        })
      }
      expect(broken).toEqual([])
      expect(errors).toEqual([])
    }
  )
}

test('the packed Vue 2.7 example selects, updates and remounts its canvas', async ({
  page,
  baseURL
}) => {
  const errors: string[] = []
  const external: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === baseURL) return route.continue()
    external.push(url)
    return route.abort()
  })
  await page.goto(
    '/storybook/iframe.html?id=integration-demos--vue-standalone-27&viewMode=story'
  )
  await expect(
    page.getByRole('heading', { name: 'Use the engine in Vue 2.7' })
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Read source' })).toHaveAttribute(
    'href',
    '../source/examples/vue/standalone-2.7/main.ts.html'
  )
  const example = page.frameLocator('iframe.catalog-frame')
  const canvas = example
    .getByRole('img', { name: 'Relationship graph' })
    .locator('canvas')
  await expect(canvas).toHaveCount(1)
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('Expected the mounted Vue 2.7 canvas')
  await canvas.click({
    position: { x: bounds.width / 2 - 100, y: bounds.height / 2 }
  })
  await expect(example.getByLabel('Selection', { exact: true })).toHaveText(
    'source'
  )
  const companion = example.getByRole('region', {
    name: 'Relationship graph items'
  })
  const navigation = example.getByRole('group', {
    name: 'Relationship overview navigation'
  })
  await expect(
    companion.getByRole('checkbox', { name: 'Select node Source' })
  ).toBeChecked()
  await expect(navigation).toHaveAttribute('data-node-count', '2')
  await example.getByRole('button', { name: 'Update graph' }).click()
  await expect(
    companion.getByRole('button', { name: 'Focus node Target 1' })
  ).toBeVisible()
  await example.getByRole('button', { name: 'Wider view' }).click()
  await expect(
    example.getByRole('button', { name: 'Closer view' })
  ).toBeVisible()
  await expect(canvas).toHaveCount(1)
  await example.getByRole('button', { name: 'Unmount graph' }).click()
  await expect(canvas).toHaveCount(0)
  await expect(navigation).toHaveCount(0)
  await expect(companion).toHaveCount(0)
  await example.getByRole('button', { name: 'Mount graph' }).click()
  await expect(canvas).toHaveCount(1)
  await expect(navigation).toHaveAttribute('data-node-count', '2')
  expect(errors).toEqual([])
  expect(external).toEqual([])
})

test('real binding bundles mount in their Storybook frames', async ({
  page
}) => {
  for (const id of [
    'angular-basic',
    'svelte-basic',
    'vue-basic',
    'react-callbacks'
  ]) {
    const story = stories.find((row) => row.id.endsWith('--' + id))
    expect(story, id).toBeDefined()
    await page.goto(
      '/storybook/iframe.html?id=' + story?.id + '&viewMode=story'
    )
    const example = page.frameLocator('iframe.catalog-frame')
    await expect(example.locator('canvas').first(), id).toBeVisible()
    await page.getByRole('button', { name: 'Reset example' }).click()
    await expect(example.locator('canvas').first(), id).toBeVisible()
  }
})

test('the full binding demos add data, recover and mount again', async ({
  page
}) => {
  // The Storybook frame hides these controls. The full page keeps them.
  for (const id of ['angular-basic', 'svelte-basic', 'vue-basic']) {
    await page.goto('/' + id.replace('-', '/') + '/')
    await expect(page.locator('canvas').first(), id).toBeVisible()
    if (id === 'svelte-basic') {
      await expect(
        page.getByRole('region', { name: 'Service dependency graph' })
      ).toBeVisible()
      await page
        .locator('canvas')
        .first()
        .dispatchEvent('wheel', { deltaY: -120, clientX: 100, clientY: 100 })
      await expect(page.getByLabel('Viewport zoom')).toHaveText(
        /^[0-9]+\.[0-9]{3}$/
      )
      await page.getByRole('button', { name: 'Submit duplicate node' }).click()
      await expect(page.getByRole('alert')).toContainText(/duplicate/i)
      await expect(page.locator('canvas').first()).toBeVisible()
      await page.getByRole('button', { name: 'Restore graph' }).click()
      await expect(page.getByRole('alert')).toHaveCount(0)
    }
    const add = id === 'vue-basic' ? 'Add audit service' : 'Add queue'
    await page.getByRole('button', { name: add }).click()
    if (id === 'svelte-basic')
      await expect(page.getByLabel('Graph event')).toHaveText(/^graph:/)
    if (id === 'vue-basic')
      await expect(page.locator('#vue-status')).toHaveAttribute(
        'data-nodes',
        '5'
      )
    await page.getByRole('button', { name: 'Unmount graph' }).click()
    await expect(page.locator('canvas')).toHaveCount(0)
    if (id === 'angular-basic')
      await expect(page.getByLabel('Disposed layout count')).toHaveText(
        /^[1-9][0-9]*$/
      )
    await page.getByRole('button', { name: 'Mount graph' }).click()
    await expect(page.locator('canvas').first()).toBeVisible()
  }
})

test('public API playgrounds show JSON errors, worker output and the canvas fallback', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=recipes--validate-and-serialize-graph&viewMode=story'
  )
  await page.getByRole('button', { name: 'Validate graph' }).click()
  await expect(page.getByText('2 nodes and 1 edges')).toBeVisible()
  await page.getByLabel('Preset').selectOption('Missing edge target')
  await page.getByRole('button', { name: 'Validate graph' }).click()
  await expect(page.getByRole('status')).toHaveText('MISSING_EDGE_TARGET')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.getByLabel('Preset')).toHaveValue('Valid')

  await page.goto(
    '/storybook/iframe.html?id=recipes--browser-worker-layout&viewMode=story'
  )
  await page.getByRole('button', { name: 'Arrange services' }).click()
  await expect(page.getByRole('status')).toContainText('"backend": "worker"')
  await expect(page.getByRole('status')).toContainText('"positions"')
  await page.getByLabel('Layout backend').selectOption('cpu')
  await page.getByRole('button', { name: 'Arrange services' }).click()
  await expect(page.getByRole('status')).toContainText('"backend": "cpu"')

  await page.goto(
    '/storybook/iframe.html?id=recipes--web-gl-fallback&viewMode=story'
  )
  await page.getByLabel('Disable WebGL').check()
  await expect(page.locator('[data-backend]')).toHaveAttribute(
    'data-backend',
    'canvas'
  )
  await expect(page.getByRole('status')).toContainText('webgl-unavailable')
  await page.getByText('Backend report and capability matrix').click()
  const backendReport = page.getByLabel('Backend report')
  await expect(backendReport).toContainText('dashed edges')
  await page.getByLabel('Renderer preference').selectOption('canvas')
  await expect(page.getByRole('status')).toHaveText('canvas')

  await page.goto(
    '/storybook/iframe.html?id=spatial-react--controlled-selection&viewMode=story'
  )
  await page.getByRole('button', { name: 'Select Gateway' }).click()
  await page.getByRole('button', { name: 'Read renderer selection' }).click()
  await expect(page.getByRole('status')).toHaveText('Gateway')
  await page.getByRole('button', { name: 'Validate coordinate units' }).click()
  await expect(page.getByRole('status')).toHaveText('XYZ binding accepted in m')
  await page
    .getByRole('button', { name: 'Try missing coordinate units' })
    .click()
  await expect(page.getByRole('status')).toContainText('needs non-empty units')

  await page.goto(
    '/storybook/iframe.html?id=headless-export--validate-before-launching&viewMode=story'
  )
  await expect(page.getByRole('status')).toContainText('INVALID_INPUT')
  await page.getByLabel('Request').selectOption('aborted')
  await expect(page.getByRole('status')).toContainText('ABORTED')

  await page.goto(
    '/storybook/iframe.html?id=force-fallback--gpu-node-budget&viewMode=story'
  )
  await page.getByRole('button', { name: 'Arrange services' }).click()
  await expect(page.getByRole('status')).toContainText(
    '"fallbackReason": "graph-too-large"'
  )
  await page.getByLabel('Fallback').selectOption('error')
  await page.getByRole('button', { name: 'Arrange services' }).click()
  await expect(page.getByRole('status')).toContainText(
    'GPU force layout unavailable'
  )
})

test('Node export recipe links to the public guide and exposes the installed consumer source', async ({
  page,
  request
}) => {
  await page.goto(
    '/storybook/iframe.html?id=headless-export--verified-formats&viewMode=story'
  )
  await expect(
    page.getByRole('heading', { name: 'Export PNG, SVG and PDF from Node.js' })
  ).toBeVisible()
  const guide = page.getByRole('link', { name: 'Node.js export guide' })
  const href = await guide.getAttribute('href')
  if (!href) throw new Error('Node.js export guide URL is missing.')
  const guidePage = await request.get(new URL(href, page.url()).href)
  expect(guidePage.ok()).toBe(true)
  expect(await guidePage.text()).toContain('Export PNG, SVG and PDF from Node')
  await page.getByText('Node.js export recipe', { exact: true }).click()
  await expect(page.locator('main details code')).toContainText(
    'runGraphExportJob'
  )
})

for (const [format, label] of [
  ['graphml', 'GraphML'],
  ['gexf', 'GEXF']
]) {
  test(
    'XML exchange roundtrips and enforces limits in ' + label,
    async ({ page }) => {
      await page.goto(
        '/storybook/iframe.html?id=xml-exchange--' + format + '&viewMode=story'
      )
      const run = page.getByRole('button', { name: 'Inspect roundtrip' })
      const result = page.locator('.result')
      await run.click()
      await expect(result).toHaveText(label + ' roundtrip completed')
      await expect(page.getByText(/"exported":/).first()).toBeVisible()
      await expect(
        page.getByText(/"9223372036854775807"/).first()
      ).toBeVisible()
      if (format === 'gexf')
        await expect(page.getByText(/"weight": 0.5/).first()).toBeVisible()
      const canonical = page.getByText('Canonical XML', { exact: true })
      await canonical.click()
      const xml = page
        .locator('details')
        .filter({ has: canonical })
        .locator('pre')
      await expect(xml).toContainText(
        format === 'gexf' ? 'id="gexf:edge:0"' : 'edgedefault="directed"'
      )
      await page.getByLabel('Limit to one node').check()
      await run.click()
      await expect(result).toContainText(label.toUpperCase() + '_LIMIT')
      await expect(result).toContainText('"ok": false')
      await expect(result).toContainText('"issuesTruncated": false')
      await expect(canonical).toHaveCount(0)
      await page.getByRole('button', { name: 'Reset', exact: true }).click()
      await expect(page.getByLabel('Limit to one node')).not.toBeChecked()
      await run.click()
      await expect(result).toHaveText(label + ' roundtrip completed')
    }
  )
}

test('GEXF visuals from Gephi roundtrip and name the skipped edge shape', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=xml-exchange--gexf-visuals&viewMode=story'
  )
  await page.getByRole('button', { name: 'Inspect roundtrip' }).click()
  await expect(page.locator('.result')).toHaveText('GEXF roundtrip completed')
  const parsed = page.locator('details').filter({
    hasText: 'Parsed fields and report'
  })
  await expect(parsed).toContainText('"fill": "#f55b5b"')
  await expect(parsed).toContainText('Skipped the edge shape')
})

test('GraphML compounds and missing ports fail without a partial document', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=xml-exchange--graphml-compounds&viewMode=story'
  )
  const source = page.getByRole('textbox', { name: 'Source XML' })
  const run = page.getByRole('button', { name: 'Inspect roundtrip' })
  const result = page.locator('pre[role="status"]')
  await expect(source).toHaveValue(
    /region-01[\s\S]*team-02[\s\S]*directed="true"/
  )
  await run.click()
  await expect(result).toContainText('GRAPHML_UNSUPPORTED')
  await expect(result).toContainText('Nested graphs')
  await expect(result).toContainText('"itemId": "region-01"')
  await expect(page.getByText('Parsed fields and report')).toHaveCount(0)
  await expect(page.getByText('Canonical XML')).toHaveCount(0)

  await page.getByRole('checkbox', { name: 'Limit to one node' }).check()
  await run.click()
  await expect(result).toContainText('GRAPHML_LIMIT')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await page.getByRole('button', { name: 'Load missing-port sample' }).click()
  await run.click()
  await expect(result).toContainText('GRAPHML_UNSUPPORTED')
  await expect(result).toContainText('Edge port references')
  await expect(result).toContainText('"itemId": "request"')
  await expect(page.getByText('Canonical XML')).toHaveCount(0)
  await page.getByText('Copyable example', { exact: true }).click()
  await expect(page.locator('main details code')).toContainText('parseGraphMl')
  await expect(page.locator('main details code')).toContainText('region-01')
})

test('XML input budgets reject within each documented resource boundary', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=xml-budgets--compare-input-limits&viewMode=story'
  )
  const control = page.getByRole('combobox', { name: 'Parser budget' })
  await expect(control).toBeVisible()
  const budgets = await control.locator('option').allTextContents()
  expect(budgets).toHaveLength(12)
  const graphml = page.getByRole('row', { name: /^GraphML Rejected/ })
  const gexf = page.getByRole('row', { name: /^GEXF Rejected/ })
  for (const budget of budgets) {
    await control.selectOption(budget)
    if (budget === 'Retained diagnostics') {
      await expect(graphml).toContainText('1 (truncated)')
      await expect(gexf).toContainText('1 (truncated)')
    } else {
      await expect(graphml).toContainText('GRAPHML_LIMIT')
      await expect(gexf).toContainText('GEXF_LIMIT')
    }
  }
})

test('CSV import diagnostics preserve row, table and failed column', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=csv-diagnostics--inspect-import&viewMode=story'
  )
  const control = page.getByRole('combobox', { name: 'Sample edge' })
  const result = page.locator('pre[role=status]')
  await expect(result).toContainText('"directed": false')
  await expect(result).toContainText('"direction": "no"')
  await control.selectOption('Invalid direction')
  await expect(result).toContainText('INVALID_EDGE')
  await expect(result).toContainText('"field": "directed"')
  await expect(result).toContainText('"column": "direction"')
  await expect(result).toContainText('"itemId": "request"')
  await control.selectOption('Missing target node')
  await expect(result).toContainText('MISSING_EDGE_TARGET')
  await expect(result).toContainText('"table": "edges"')
  await control.selectOption('Unclosed quotation')
  await expect(result).toContainText('CSV_SYNTAX')
  await expect(result).toContainText('"line": 2')
  await expect(result).toContainText('"columnIndex": 2')
})

test('exchange configuration lists the import functions and uses CSV table options', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=exchange-package-metadata--compare-exports&viewMode=story'
  )
  const table = page.getByRole('table', { name: 'Import and export functions' })
  await expect(
    table.getByRole('row', { name: /@graphspotlight\/adapter-csv/ })
  ).toContainText('parseCsvGraph')
  await expect(
    table.getByRole('row', { name: /@graphspotlight\/adapter-gexf/ })
  ).toContainText('serializeGexf')
  await expect(
    table.getByRole('row', { name: /@graphspotlight\/adapter-graphml/ })
  ).toContainText('parseGraphMl')
  await expect(
    table.getByRole('row', { name: /@graphspotlight\/adapter-graphology/ })
  ).toContainText('graphologyToRawGraph')

  await page.goto(
    '/storybook/iframe.html?id=csv-diagnostics--table-options&viewMode=story'
  )
  const control = page.getByRole('combobox', { name: 'Table case' })
  const state = page.locator('pre[role=status]')
  await expect(state).toContainText('"label": "Gateway"')
  for (const [preset, code] of [
    ['Input size', 'CSV_LIMIT'],
    ['Row limit', 'CSV_LIMIT'],
    ['Column limit', 'CSV_LIMIT'],
    ['Diagnostic limit', 'CSV_ROW_LENGTH']
  ]) {
    await control.selectOption(preset)
    await expect(state).toContainText(code)
  }
  await expect(state).toContainText('"issuesTruncated": true')
})

test('a typing source is visible in the public API index', async ({ page }) => {
  await page.goto(
    '/storybook/iframe.html?id=api-index--browse-exports&viewMode=story'
  )
  await page
    .getByRole('searchbox', { name: 'Public symbol or member' })
    .fill('GraphologySnapshotError.new')
  const row = page
    .getByText('GraphologySnapshotError.new', { exact: true })
    .locator('xpath=../..')
  await expect(row.getByText(/throw new GraphologySnapshotError/)).toBeVisible()
  await expect(row.getByText(/graphology-contracts.ts:/)).toBeVisible()
  await expect(
    row.getByRole('link', {
      name: 'Exchange data with Graphology'
    })
  ).toHaveAttribute('href', './?path=/story/graphology-contracts--walk-through')
})

test('Graphology mapping, pull and export preserve explicit ownership', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=graphology-contracts--walk-through&viewMode=story'
  )
  const result = page.locator('pre[role=status]')
  const workflow = page.getByRole('combobox', { name: 'Workflow' })
  await expect(result).toContainText('request: gateway → orders')
  await expect(result).toContainText('"observedAdditions": 1')
  await expect(result).toContainText('"style": "dashed"')
  await workflow.selectOption('pull')
  await expect(result).toContainText('"status": "applied"')
  await expect(result).toContainText('"status": "unchanged"')
  await expect(result).toContainText('"graphAttributeKeysExcluded": 1')
  const preset = page.getByRole('combobox', { name: 'Pull case' })
  for (const value of [
    'Node budget',
    'Edge budget',
    'Value depth',
    'JSON entries',
    'String budget'
  ]) {
    await preset.selectOption(value)
    await expect(result).toContainText('"targetCommitted": false')
    await expect(result).toContainText('"retained": 0')
  }
  await preset.selectOption('Mapper rejects source')
  await expect(result).toContainText('required-label')
  await expect(result).toContainText('"phase": "mapping"')
  await workflow.selectOption('export')
  await expect(result).toContainText('"samplesTruncated": true')
  await expect(result).toContainText('"directed": true')
  await page.getByLabel('Project custom attributes').check()
  await expect(result).toContainText('"copiedLabel": "Gateway"')
  await expect(result).toContainText('"kind": "request"')
  await expect(result).toContainText('"samplesTruncated": false')
})

test('Spatial React exposes camera changes and paints the requested theme', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=spatial-react--controlled-camera&viewMode=story'
  )
  const host = page.locator('[data-graphora-spatial-view]')
  const canvas = host.locator('canvas')
  const result = page.locator('pre[role=status]')
  await expect(host).toHaveCSS('height', '300px')
  await expect(canvas).toBeVisible()
  await page.getByRole('button', { name: 'Read camera' }).click()
  await expect(result).toContainText('"yaw": 0.5')
  await page.getByRole('button', { name: 'Turn the camera to 1.25' }).click()
  await page.getByRole('button', { name: 'Read camera' }).click()
  await expect(result).toContainText('"yaw": 1.25')
  const distance = (await result.textContent()) ?? ''
  await canvas.dispatchEvent('wheel', {
    deltaY: 120,
    clientX: 200,
    clientY: 100
  })
  await expect(result).toHaveText(distance)
  await canvas.dispatchEvent('wheel', {
    deltaY: 120,
    ctrlKey: true,
    clientX: 200,
    clientY: 100
  })
  await expect(result).not.toHaveText(distance)
  await expect
    .poll(async () =>
      canvas.evaluate((node: HTMLCanvasElement) => {
        const context = node.getContext('2d')
        if (!context) return false
        const bytes = context.getImageData(0, 0, node.width, node.height).data
        let background = false
        let nodeColor = 0
        for (let i = 0; i < bytes.length; i += 4) {
          if (bytes[i] === 237 && bytes[i + 1] === 245 && bytes[i + 2] === 242)
            background = true
          if (bytes[i] === 19 && bytes[i + 1] === 122 && bytes[i + 2] === 103)
            nodeColor++
          if (background && nodeColor > 350) return true
        }
        return false
      })
    )
    .toBe(true)
})

test('density and minimap expose derived geometry and real input', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=overview-layers--density-and-minimap&viewMode=story'
  )
  const status = page.locator('pre[role=status]')
  await expect(status).toContainText('"weight": 10')
  await expect(status).toContainText('"maxY":')
  await page.getByLabel('Zoom to detail').check()
  await expect(status).toContainText('Density overview off')
  await page.getByLabel('Zoom to detail').uncheck()
  await page.getByLabel('Require five visible nodes').check()
  await expect(status).toContainText('Density overview off')
  await page
    .getByRole('combobox', { name: 'Overview type' })
    .selectOption('minimap')
  const panel = page.locator('[data-minimap-panel]')
  const navigation = page.getByRole('group', {
    name: 'Service overview navigation'
  })
  await expect(panel.locator('[data-graphora-minimap]')).toBeVisible()
  await expect(status).toContainText('"height": 112')
  const appearance = page.getByRole('combobox', { name: 'Map appearance' })
  await appearance.selectOption('graph')
  await expect(status).toContainText('"theme": "graph"')
  const readMap = async () => JSON.parse((await status.textContent()) || '{}')
  const model = await readMap()
  const target = model.nodes.find(({ id }: { id: string }) => id === 'd')
  expect(target).toMatchObject({
    width: expect.any(Number),
    height: expect.any(Number),
    opacity: 1
  })
  expect(model.roundTrip.x).toBeCloseTo(model.nodes[0].x)
  const sample = () =>
    navigation.evaluate(
      (element, point) => {
        const canvas = element as HTMLCanvasElement
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Expected a drawing surface.')
        const scale = canvas.width / canvas.clientWidth
        return Array.from(
          context.getImageData(
            Math.round(point.x * scale),
            Math.round(point.y * scale),
            1,
            1
          ).data
        )
      },
      { x: target.x, y: target.y }
    )
  const originalPaint = await sample()
  await page.getByRole('button', { name: 'Toggle service warning' }).click()
  await expect.poll(sample).not.toEqual(originalPaint)
  await appearance.selectOption('custom')
  await expect(status).toContainText('"theme": "custom"')
  expect((await readMap()).visualCalls).toBeGreaterThan(0)
  const before = (await status.textContent()) ?? ''
  await navigation.press('ArrowRight')
  await page.getByRole('button', { name: 'Read viewport' }).click()
  await expect(status).not.toHaveText(before)
  await page.getByLabel('Use a separate minimap panel').uncheck()
  await expect(panel.locator('[data-graphora-minimap]')).toHaveCount(0)
  await expect(navigation).toBeVisible()
})

test('service network analysis preserves parallel edges, budgets and the minimum cut', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=service-analysis--paths-flow-and-change&viewMode=story'
  )
  const result = page.locator('pre[role=status]')
  const operation = page.getByRole('combobox', { name: 'Operation' })
  await expect(result).toContainText('parallel')
  await expect(result).toContainText('"totalWeight": 3')
  await page.getByLabel('Traverse directed edges backwards').check()
  await expect(result).toContainText('"totalWeight": 12')
  await page.getByLabel('Limit edge visits').check()
  await expect(result).toContainText('"status": "edges"')
  await operation.selectOption('flow')
  await expect(result).toContainText('"value": 5')
  await expect(result).toContainText('"minimumCut": {')
  await page.getByLabel('Treat every edge as undirected').check()
  await expect(result).toContainText('"value": 12')
  await page.getByLabel('Limit edge visits').check()
  await expect(result).toContainText('"minimumCut": null')
  await operation.selectOption('compare')
  await expect(result).toContainText('"changed": false')
  await page.getByLabel('Replace node data and rewire an edge').check()
  await expect(result).toContainText('"changed": true')
  await expect(result).toContainText(/"changedNodes":\s*\[\s*"api"/)
  await expect(result).toContainText(/"changedEdges":\s*\[\s*"read"/)
})

test('edge presentation traces crossing arcs and reports marker, SVG and budget results', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=edge-presentation--crossings-and-markers&viewMode=story'
  )
  const result = page.locator('pre[role=status]')
  await expect(result).toContainText('"status": "complete"')
  await expect(result).toContainText('"crossedEdgeId": "horizontal"')
  await expect(result).toContainText('"tipHit": true')
  await expect(result).toContainText('"svg": "M ')
  const canvas = page.getByLabel('Crossing service links')
  const bridge = JSON.parse((await result.textContent()) ?? '').crossings
    .bridges[0]
  await canvas.click({ position: bridge.source })
  await expect(page.getByText('Bridge hit', { exact: true })).toBeVisible()
  await page.getByLabel('Dashes with diamond marker').check()
  await expect(result).toContainText('"shape": "diamond"')
  await expect(result).toContainText('"offset": 12')
  const report = JSON.parse((await result.textContent()) ?? '{}')
  expect(
    report.routeVariants.map(
      ({ path }: { path: { kind: string } }) => path.kind
    )
  ).toEqual(['line', 'quadratic', 'polyline', 'loop'])
  expect(
    report.markerVariants.map(({ kind }: { kind: string }) => kind)
  ).toEqual(['circle', 'segment', 'path', 'path'])
  const selector = page.getByRole('combobox', { name: 'Crossing policy' })
  await selector.selectOption('limited')
  await expect(result).toContainText('"status": "partial"')
  await selector.selectOption('minimum zoom')
  await expect(result).toContainText('"status": "below-zoom"')
})

test('the API index displays type-only accepted values separately from runtime stories', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=api-index--browse-exports&viewMode=story'
  )
  await page
    .getByRole('searchbox', { name: 'Public symbol or member' })
    .fill('GraphEngineRenderMode')
  await page.getByText('Type-checked values', { exact: true }).click()
  await expect(
    page.getByText(
      'Schedule rendering through the configured render scheduler.'
    )
  ).toBeVisible()
  await expect(
    page.getByText(/as const satisfies readonly GraphEngineRenderMode/)
  ).toBeVisible()
  await expect(
    page.getByText('Read the declaration reference', { exact: true })
  ).toHaveCount(0)
})

test('camera and region apply the visible selection bounds and budget', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=camera-region--bound-camera-and-pick&viewMode=story'
  )
  const result = page.locator('pre[role=status]')
  const surface = page.getByRole('region', {
    name: 'Service selection surface'
  })
  const canvas = surface.locator('canvas').first()
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('Service selection surface is unavailable.')
  await page.mouse.move(box.x + 5, box.y + 5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 5)
  await page.mouse.up()
  await expect(surface.locator('[data-graphora-region]')).toBeVisible()
  await page.getByRole('button', { name: 'Select left half' }).click()
  await expect(result).toContainText('"api"')
  await expect(result).toContainText('"nodeMatch": "center"')
  await expect(surface.locator('[data-graphora-region]')).toBeVisible()
  await page.getByLabel('Limit to one selection ID').check()
  await page.getByRole('button', { name: 'Select left half' }).click()
  await expect(result).toContainText(/result-budget|selection-budget/)
  await surface.press('Escape')
  await expect(result).toContainText('"operation": "escape"')
  await expect(surface.locator('[data-graphora-region]')).toBeHidden()
  await page.getByRole('button', { name: 'Fit left region' }).click()
  await expect(result).toContainText('"operation": "fit left region"')
  await page.getByRole('button', { name: 'Constrain camera' }).click()
  await expect(result).toContainText('"zoom": 2')
  await page.getByRole('button', { name: 'Pan near right edge' }).click()
  await expect(result).toContainText('"operation": "edge pan"')
})

test('layout workbench runs measured repair, insertion and rejection cases', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layout-workbench--algorithms-and-diagnostics&viewMode=story'
  )
  const operation = page.getByRole('combobox', { name: 'Layout operation' })
  const result = page.locator('pre[role=status]')
  const failure = page.getByLabel('Test the failure boundary')
  await expect(result).toContainText('"deterministic": true')
  await expect(result).toContainText('"iterations": 120')
  await operation.selectOption('repair')
  await expect(result).toContainText('"status": "separated"')
  await failure.check()
  await expect(result).toContainText('"status": "work-limit"')
  await operation.selectOption('insert')
  await expect(result).toContainText('"status": "inserted"')
  await failure.check()
  await expect(result).toContainText('"status": "limited"')
  await operation.selectOption('diagnostics')
  await expect(result).toContainText('"validated": "Valid simulation frame"')
  await failure.check()
  await expect(result).toContainText('Invalid simulation frame metadata')
  await expect(result).toContainText('"accessor": "nodeCharge"')
  await expect(result).toContainText('Layout pipeline')
})

test('layout Worker exchange verifies typed DTO, cancellation and ownership', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=worker-protocol--ownership-and-wire&viewMode=story'
  )
  const workerRoute = page.getByRole('combobox', { name: 'Worker route' })
  const result = page.locator('pre[role=status]')
  await expect(result).toContainText('"type": "result"')
  await expect(result).toContainText('"invalidTagAccepted": false')
  await expect(result).toContainText('"group": "primary"')
  await expect(result).not.toContainText('Example team')
  await page.getByLabel('Request unsupported edge routes').check()
  await expect(result).toContainText('"type": "error"')
  await expect(result).toContainText('does not compute artifacts')
  await page.getByLabel('Request unsupported edge routes').uncheck()
  await page.getByLabel('Cancel before layout').check()
  await expect(result).toContainText('"type": "cancelled"')
  await workerRoute.selectOption('transport')
  await expect(result).toContainText('"workersAfterRun": 0')
  await expect(result).toContainText(/cancell?ed/i)
  await page.getByLabel('Use shared Worker').check()
  await expect(result).toContainText('"workersAfterRun": 1')
  await workerRoute.selectOption('layouts')
  await expect(result).toContainText('incrementally add audit')
  await expect(result).toContainText('"customIncrementalWorkers": 1')
  await expect(result).toContainText('"name": "hierarchy"')
  await page.getByLabel('Use custom force Worker').check()
  await expect(result).toContainText('"abortSignal": true')
  await expect(result).toContainText('"audit"')
  await expect(result).toContainText('"name": "application-force"')
  await workerRoute.selectOption('owned')
  await expect(result).toContainText('"afterDispose": 0')
  await expect(result).toContainText(/cancell?ed/i)
  const owned = JSON.parse((await result.textContent()) || '{}')
  expect(owned.result.cancelledRuns).toEqual([1])
  expect(owned.result.positions).toHaveLength(2)
  await workerRoute.selectOption('message-error')
  await expect(result).toContainText('"received": "messageerror"')
  await expect(result).toContainText(
    'Browser Worker layout returned an unreadable message.'
  )
})

test('measured ELK returns real JSON sections and rejects unsupported constraints before posting', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=elk-arrangement--inspect-exchange&viewMode=story'
  )
  const result = page.locator('pre[role=status]')
  await expect(result).toContainText('"preflight": "supported"')
  await expect(result).toContainText('"elk.direction": "DOWN"')
  await expect(result).toContainText('"sections": [')
  await expect(result).toContainText('"sent": 1')
  await expect(result).toContainText('"listening": 0')
  await page.getByLabel('Horizontal polyline routes').check()
  await expect(result).toContainText('"elk.direction": "RIGHT"')
  await expect(result).toContainText('"elk.edgeRouting": "POLYLINE"')
  await expect(result).toContainText('NODES_AND_EDGES')
  await page.getByLabel('Request exact pins and unnamed ports').check()
  await expect(result).toContainText('"preflight": "unsupported"')
  await expect(result).toContainText('"sent": 0')
  for (const issue of ['fixed-nodes', 'unknown-fixed-node', 'ports'])
    await expect(result).toContainText('"code": "' + issue + '"')
})

test('semantic publication proves witnesses, contribution weights and rejected replacements', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=semantic-publishing--inspect-provenance&viewMode=story'
  )
  const report = page.locator('pre[role=status]')
  await expect(report).toContainText('"exactProjectedEdgeFound": true')
  await expect(report).toContainText('"one-shortest-path"')
  await expect(report).toContainText('"from-queue"')
  await page.getByLabel('Try an invalid replacement').check()
  await expect(report).toContainText('GraphViewProjectionError')
  await expect(report).toContainText('"retainedPublishedView": true')
  await page.getByLabel('View edges').selectOption('aggregation')
  await expect(report).toContainText('"sum": 40')
  await expect(report).toContainText('"weight": 29')
  await expect(report).toContainText('GraphViewAggregationError')
  await expect(report).toContainText('"field": "weight"')
  await expect(report).toContainText('"sourceUnaffected": true')
  await page.getByLabel('View edges').selectOption('grouped')
  await expect(report).toContainText('"count": 2')
  await expect(report).toContainText('"sum": 40')
  await expect(report).toContainText('"label": "Requests: 40"')
  await expect(report).toContainText('"retainedPublishedView": true')
  await page.getByLabel('Show group edge label').uncheck()
  await expect(report).not.toContainText('Requests: 40')
  await expect(report).toContainText('"sum": 40')
})

test('annotation ledger edits text, navigates owners and distinguishes rejection from committed observer failure', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=annotation-ledger--edit-and-inspect&viewMode=story'
  )
  const report = page.getByRole('status', { name: 'Annotation audit' })
  await expect(report).toContainText('"owner-missing"')
  await expect(report).toContainText('"offscreen"')
  await page.getByRole('button', { name: 'Edit annotation review' }).click()
  await page
    .getByRole('textbox', { name: 'Annotation text: review' })
    .fill('Read the billing queue')
  await page
    .getByRole('button', { name: 'Save annotation', exact: true })
    .click()
  await expect(report).toContainText('Read the billing queue')
  await page.getByRole('button', { name: 'Show annotation anchor' }).click()
  await expect(report).toContainText('"selected": "review"')
  await page.getByRole('button', { name: 'Restore saved notes' }).click()
  await expect(report).toContainText('"savedSchema": 1')
  await page
    .getByRole('button', { name: 'Try a position that is too far away' })
    .click()
  await expect(report).toContainText('"ceiling": 100000000')
  await expect(report).toContainText('"retainedRevision": true')
  await page
    .getByRole('button', { name: 'Try an offset that is too large' })
    .click()
  await expect(report).toContainText('"ceiling": 10000')
  await page
    .getByRole('button', { name: 'Save with a failing observer' })
    .click()
  await expect(report).toContainText('Downstream digest failed')
  await expect(report).toContainText('"committedDespiteObserverFailure": true')
  await page
    .getByRole('button', { name: 'Remove the retiring service note' })
    .click()
  await expect(report).toContainText('"removed": true')
  await expect(report).not.toContainText('Waiting for retiring service')
  const value = JSON.parse((await report.textContent()) || '{}')
  expect(value.ownerView.version).toBe(1)
  expect(value.notes[0]).toMatchObject({ id: 'review', isBadge: false })
  expect(value.notes[0].ownerSize.x).toBeGreaterThan(0)
  expect(value.notes[0].paper.width).toBe(value.notes[0].layout.width)
  expect(value.provenance.nodes).toContainEqual(
    expect.objectContaining({
      kind: 'source',
      visibleKey: 'api',
      sourceNodeKeys: ['api']
    })
  )
  await page.getByRole('button', { name: 'Show only notes at a place' }).click()
  const { diagnostic } = JSON.parse((await report.textContent()) || '{}')
  expect(diagnostic.drawn).toEqual(['remote'])
})

test('binding lifecycle mounts a React edge overlay and toggles real React and Vue extensions', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=binding-lifecycle--compare-ownership&viewMode=story'
  )
  const react = page.getByRole('status', { name: 'React binding readout' })
  const vue = page.getByRole('status', { name: 'Vue binding readout' })
  const overlay = page.getByRole('button', { name: 'Inspect traffic overlay' })
  await expect(react).toContainText('2 services · disabled')
  await expect(vue).toContainText('2 services · disabled')
  await overlay.click()
  await expect(
    page.getByRole('button', { name: /Daily requests.*1 link/ })
  ).toBeVisible()
  await page
    .getByRole('checkbox', { name: 'SVG traffic marker', exact: true })
    .check()
  await expect(
    page.locator('svg text[aria-label="SVG traffic marker"]')
  ).toBeVisible()
  await page
    .getByRole('checkbox', { name: 'SVG traffic marker', exact: true })
    .uncheck()
  await page.getByRole('button', { name: 'Hide traffic overlay' }).click()
  await expect(
    page.getByRole('button', { name: /Daily requests.*1 link/ })
  ).toHaveCount(0)
  await page.getByLabel('Enable React extension').check()
  await expect(react).toContainText('active')
  await page.getByRole('button', { name: 'Add monitored service' }).click()
  await expect(react).toContainText('3 services · observed edit')
  await page.getByLabel('Enable React extension').uncheck()
  await expect(react).toContainText('cleaned up')
  await page.getByLabel('Enable Vue extension').check()
  await expect(vue).toContainText('active · enabled')
  await page.getByRole('button', { name: 'Add Vue service' }).click()
  await expect(vue).toContainText('3 services · observed edit')
  await page.getByLabel('Enable Vue extension').uncheck()
  await expect(vue).toContainText('cleaned up')
  const policy = page.getByLabel('Resolved Vue interaction policy')
  await expect(policy).toContainText('"pan": true')
  await page.getByLabel('Allow Vue interaction policy').uncheck()
  await expect(policy).toContainText('"pan": false')
})

test('palette history handles keyboard placement and undo, and compares real label hits', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=palette-history--edit-with-keyboard&viewMode=story'
  )
  const result = page.getByRole('status')
  const graph = page.getByRole('region', { name: 'Editable service graph' })
  await page
    .getByRole('button', { name: 'Place monitoring relay' })
    .press('Enter')
  await expect(result).toContainText('added relay')
  await expect(result).toContainText('"halfExtent"')
  await graph.press('Control+z')
  await expect(result).toContainText('"action": "undo"')
  await expect(result).not.toContainText('"id": "relay"')
  await graph.press('Control+Shift+z')
  await expect(result).toContainText('"action": "redo"')
  await expect(result).toContainText('"id": "relay"')
  const relay = page.getByRole('button', { name: 'Place monitoring relay' })
  await relay.press('Space')
  await expect(result).toContainText('added relay-2')
  const [item, surface] = await Promise.all([
    relay.boundingBox(),
    graph.boundingBox()
  ])
  if (!item || !surface) throw new Error('The palette or graph is unavailable.')
  await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    surface.x + surface.width / 2 + 38,
    surface.y + surface.height / 2 + 17,
    { steps: 6 }
  )
  await page.mouse.up()
  await expect(result).toContainText('added relay-3')
  const positioned = JSON.parse((await result.textContent())!).nodes.find(
    (node: { id: string }) => node.id === 'relay-3'
  )
  expect(positioned.position).toEqual({ x: 50, y: 25 })
  await page
    .getByRole('button', { name: 'Rename and compare gateway label' })
    .click()
  await expect(result).toContainText('"unchangedHit": true')
  await expect(result).toContainText('"changedHit": false')
  await expect(result).toContainText('Primary gateway')
})

test('geo preflight uses published anchor diagnostics and rejects invalid options without a host map', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=geo-preflight--check-map-configuration&viewMode=story'
  )
  const result = page.getByRole('status')
  await expect(result).toContainText(
    '@graphspotlight/adapter-maplibre/maplibre'
  )
  await expect(result).toContainText('mercator-latitude')
  await expect(result).toContainText('"status": "detached"')
  await expect(result).toContainText('"mapListeners": 0')
  await page.getByLabel('Try a negative cluster radius').check()
  await expect(result).toContainText('"name": "GeoAdapterError"')
  await expect(result).toContainText('"kind": "options"')
})

test('presentation timeline samples colors and flow, pauses motion and proves export bounds', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(
    '/storybook/iframe.html?id=presentation-timeline--sample-and-export&viewMode=story'
  )
  const report = page.getByRole('status')
  await expect(report).toContainText('"action": "initial frame"')
  await expect(report).toContainText('"edgeId": "traffic"')
  await page.getByRole('button', { name: 'Apply maintenance colors' }).click()
  await page.getByRole('button', { name: 'Advance 125 ms' }).click()
  await expect(report).toContainText('"status": "transitioning"')
  await expect(report).toContainText('"progress": 0.25')
  await page.getByLabel('Pause traffic flow').check()
  await expect(report).toContainText('"pauseReason": "app-paused"')
  await page.getByRole('button', { name: 'Finish color transition' }).click()
  await expect(report).toContainText('"action": "finished colors"')
  await expect(report).not.toContainText('"status": "transitioning"')
  await page.getByRole('button', { name: 'Reject a failed color rule' }).click()
  await expect(report).toContainText('"ruleId": "invalid-metric"')
  await page.getByRole('button', { name: 'Export current selection' }).click()
  await expect(report).toContainText('"type": "image/svg+xml"')
  await expect(report).toContainText('"pixelRatio": 2')
  await expect(report).toContainText('"scope": "selection"')
  await page.getByRole('button', { name: 'Test bitmap size limit' }).click()
  await expect(report).toContainText('"action": "rejected export"')
})

test('layout settings changes measured positions and shows a rejected DAG rank budget', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layout-settings--compare-arrangements&viewMode=story'
  )
  const arrangement = page.getByRole('combobox', { name: 'Arrangement' })
  const report = page.getByRole('status')
  const diagram = page.getByRole('img', {
    name: 'Computed service arrangement'
  })
  await expect(diagram.locator('circle')).toHaveCount(6)
  await expect(report).toContainText('"columns": 2')
  await page.getByLabel('Use expanded arrangement settings').check()
  await expect(report).toContainText('"columns": 3')
  await arrangement.selectOption('circular')
  await expect(report).toContainText('"preserveExistingPositions": true')
  await expect(report).toContainText('"circles": "one"')
  await arrangement.selectOption('hierarchical')
  await expect(report).toContainText('"axis": "LR"')
  await arrangement.selectOption('tree')
  await expect(report).toContainText('"mode": "spanning"')
  await arrangement.selectOption('radial')
  await expect(report).toContainText('"unreachable": true')
  await arrangement.selectOption('concentric')
  await expect(report).toContainText('"metric"')
  await page.getByLabel('Pack disconnected components').check()
  await expect(report).toContainText('"fixed": true')
  await page.getByLabel('Pack disconnected components').uncheck()
  await arrangement.selectOption('dag')
  await expect(report).toContainText('"ranks"')
  await page.getByLabel('Require an insufficient rank budget').check()
  await expect(report).toContainText(/"status": "(conflict|rank-budget)"/)
  await expect(diagram).toHaveCount(0)
  await page.getByLabel('Require an insufficient rank budget').uncheck()
  await page.getByLabel('Request conflicting ranks for Orders').check()
  await expect(report).toContainText('"status": "conflict"')
  await expect(report).toContainText('"orders"')
  await expect(diagram).toHaveCount(0)
})

test('engine journal records layout and view outcomes and respects report preferences', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=engine-journal--inspect-lifecycle&viewMode=story'
  )
  const report = page.getByRole('status')
  await expect(report).toContainText('"status": "inspected"')
  await page.getByRole('button', { name: 'Apply a layout' }).click()
  await expect(report).toContainText('"event": "layout:completed"')
  await expect(report).toContainText('"appliedNodes": 3')
  const expectLayoutEvent = async (event: string) => {
    const state = JSON.parse((await report.textContent()) || '{}')
    expect(state.lifecycle).toContainEqual(
      expect.objectContaining({
        event,
        layout: 'billing-placement',
        runId: expect.any(Number),
        snapshotVersion: expect.any(Number)
      })
    )
  }
  await page.getByRole('button', { name: 'Cancel a pending layout' }).click()
  await expect(report).toContainText('"event": "layout:cancelled"')
  await expectLayoutEvent('layout:cancelled')
  await page
    .getByRole('button', { name: 'Edit the graph during layout' })
    .click()
  await expect(report).toContainText('"event": "layout:stale"')
  await expectLayoutEvent('layout:stale')
  await page.getByRole('button', { name: 'Test a failed layout' }).click()
  await expect(report).toContainText('Layout input is unavailable')
  await expectLayoutEvent('layout:error')
  await page.getByRole('button', { name: 'Hide archive service' }).click()
  await expect(report).toContainText('"event": "view:changed"')
  await page.getByRole('button', { name: 'Reject a failed filter' }).click()
  await expect(report).toContainText('"event": "view:error"')
  await expect(report).toContainText('"retainedNodes": 3')
  await page.getByLabel('Include renderer reports').uncheck()
  await expect(report).toContainText('not-requested')
  await page.getByRole('button', { name: 'Reset journal' }).click()
  await expect(report).toContainText('"observedEvents": 0')
})

test('engine journal isolates observer errors and records recoverable paint failures', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=engine-journal--inspect-lifecycle&viewMode=story'
  )
  const status = page.getByRole('status')
  const data = async () => JSON.parse((await status.textContent()) || '{}')
  await expect(status).toContainText('mounted graph')
  await page
    .getByRole('button', { name: 'Test paint and observer failure' })
    .click()
  await expect(status).toContainText('paint failed after observer isolation')
  const failed = await data()
  expect(failed.observations).toContainEqual({
    event: 'render:before',
    error: 'The application journal listener failed.'
  })
  expect(failed.lifecycle).toContainEqual(
    expect.objectContaining({
      event: 'render:error',
      error: 'The application paint source became unavailable.',
      mode: 'immediate',
      reasons: expect.arrayContaining(['manual']),
      snapshotVersion: expect.any(Number)
    })
  )
  expect(failed.scheduled).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Recover graph paint' }).click()
  await expect(status).toContainText('paint recovered')
  const recovered = await data()
  expect(recovered.resized).toBeGreaterThan(0)
  expect(recovered.lifecycle.at(-1)).toMatchObject({ event: 'render:after' })
  expect(recovered.publisher.renderer.status).toBe('inspected')
})

test('spatial survey compares coordinate provenance, depth picking and PNG metadata', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=spatial-survey--inspect-depth-and-export&viewMode=story'
  )
  const report = page.getByRole('status')
  await expect(report).toContainText('missing-coordinates')
  await expect(report).toContainText('source-coordinates')
  await page
    .getByRole('combobox', { name: 'Coordinates' })
    .selectOption('layers')
  await expect(report).toContainText('unknown-layer')
  await expect(report).toContainText('layer-index')
  await page.getByRole('button', { name: 'View from above' }).click()
  await expect(report).toContainText('"selectedHit": "backup"')
  await page
    .getByRole('combobox', { name: 'Projection' })
    .selectOption('perspective')
  await expect(report).toContainText('"projection": "perspective"')
  await page.getByRole('button', { name: 'Focus upper backup' }).click()
  await expect(report).toContainText('"selection": "backup"')
  await page.getByRole('button', { name: 'Capture spatial PNG' }).click()
  await expect(report).toContainText('"type": "image/png"')
  await expect(report).toContainText('graphora-spatial-export')
  await expect(report).toContainText('"graphVersionUnchanged": true')
})

test('API index traces a property result to a verified browser assertion', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=api-index--browse-exports&viewMode=story'
  )
  const search = page.getByRole('searchbox')
  await search.fill('DegreeMetrics.outDegree')
  await expect(
    page.getByText('Checked executable fixture', { exact: true })
  ).toBeVisible()
  await expect(page.getByText(/tests\/analytics.test.ts:\d+/)).toBeVisible()
})

test('service records show upsert, replacement, published event payloads and rejected input', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=service-records--inspect-updates&viewMode=story'
  )
  const policy = page.getByRole('combobox', { name: 'Update policy' })
  const report = page.getByRole('status')
  await expect(report).toContainText('"changeCount": 1')
  await expect(report).toContainText('"x": -100')
  await policy.selectOption('replace')
  await expect(report).toContainText('"removedNodeIds": [')
  await expect(report).toContainText('"x": -20')
  await policy.selectOption('events')
  await expect(report).toContainText('"type": "node:positions-updated"')
  await expect(report).toContainText('"type": "edge:updated"')
  await expect(report).toContainText('"requests": 48')
  await expect(report).toContainText('"removedEdges": [')
  await policy.selectOption('reject')
  await expect(report).toContainText('MISSING_EDGE_TARGET')
  await expect(report).toContainText('"versionRetained": true')
  await expect(report).toContainText('"changeCount": 0')
})

test('layout stability preserves bounded axes and reports hierarchy and obstacle decisions', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=layout-stability--check-constraints&viewMode=story'
  )
  const mode = page.getByRole('combobox', { name: 'Layout update' })
  const run = page.getByRole('button', { name: 'Run layout update' })
  const limited = page.getByLabel('Use constrained settings')
  const report = page.getByRole('status')
  await run.click()
  await expect(report).toContainText('"unchangedX": true')
  await expect(report).toContainText('"baselineScope": "retained"')
  await limited.check()
  await run.click()
  await expect(report).toContainText('movable-capacity')
  await limited.uncheck()
  await mode.selectOption('compare')
  await run.click()
  await expect(report).toContainText('"name": "incremental"')
  await mode.selectOption('ranks')
  await run.click()
  await expect(report).toContainText('"retainedLayers"')
  await expect(report).toContainText('"name": "stable-hierarchy"')
  await mode.selectOption('routes')
  await run.click()
  await expect(report).toContainText('"status": "routed"')
  await expect(report).toContainText('"status": "reused"')
  await limited.check()
  await run.click()
  await expect(report).toContainText('"status": "work-limit"')
})

test('geographic frame picks actual graph geometry and exports an attributed composite', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=geo-frame--pick-and-capture&viewMode=story'
  )
  const report = page.getByRole('status')
  await expect(report).toContainText('"status": "ready"')
  await page.getByRole('button', { name: 'Pick gateway' }).click()
  await expect(report).toContainText('"target": "node"')
  await page.getByRole('button', { name: 'Focus storage' }).click()
  await expect(report).toContainText('"zoom": 8')
  await page.getByRole('button', { name: 'Fit survey bounds' }).click()
  await expect(report).toContainText('"zoom": 7')
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await expect(report).toContainText('"kind": "composite"')
  await expect(report).toContainText('Synthetic local map')
  await expect(report).toContainText('Service survey')
  await page.getByRole('button', { name: 'Test the image size limit' }).click()
  await expect(report).toContainText('geo-export-too-large')
  const evidence = page.getByLabel('Host source evidence')
  await evidence.selectOption('failed')
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await expect(report).toContainText('geo-export-map-error')
  await evidence.selectOption('unknown')
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await expect(report).toContainText('geo-export-source-readiness-unknown')
  await evidence.selectOption('ready')
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  await expect(report).toContainText('"kind": "composite"')
  await page.getByLabel('Enable map overlay').uncheck()
  await expect(report).toContainText('"status": "disabled"')
})

interface EditingHook {
  endpoints(): { end: string; point: { x: number; y: number } }[]
  ports(): {
    nodeId: string
    portId: string
    point: { x: number; y: number }
  }[]
}

test('standalone port editing example exposes real editing and copyable source', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=edit-demos--vanilla-edge-editing&viewMode=story'
  )
  const example = page.frameLocator('iframe.catalog-frame')
  await expect(example.locator('canvas').first()).toBeVisible()
  const status = example.locator('#status')
  await expect(status).toContainText('The server is connected to the switch.')
  // The orange end sits on the switch, the free port on the firewall below it.
  const [from, to] = await example.locator('#graph').evaluate(() => {
    const editing = (window as unknown as { __GRAPHORA_EDITING__: EditingHook })
      .__GRAPHORA_EDITING__
    return [
      editing.endpoints().find(({ end }) => end === 'source')!.point,
      editing
        .ports()
        .find(
          ({ nodeId, portId }) => nodeId === 'firewall' && portId === 'out'
        )!.point
    ]
  })
  const box = (await example.locator('#graph').boundingBox())!
  await page.mouse.move(box.x + from!.x, box.y + from!.y)
  await page.mouse.down()
  await page.mouse.move(box.x + to!.x, box.y + to!.y, { steps: 6 })
  await page.mouse.up()
  await expect(status).toHaveText('Firewall is now connected to Server.')
  await example.getByRole('button', { name: /^Undo/ }).click()
  await expect(status).toContainText('Undid')
  const link = page.getByRole('link', { name: 'Read source' })
  await expect(link).toHaveAttribute(
    'href',
    '../source/examples/vanilla/edge-editing/src/main.ts.html'
  )
  const source = await page.request.get(
    '/source/examples/vanilla/edge-editing/src/main.ts'
  )
  expect(await source.text()).toContain('const editing = createEdgeEditing')
})

test('connection workbench commits a valid connection and rejects full and protected ports', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=connection-workbench--verify-ports&viewMode=story'
  )
  const report = page.getByRole('status')
  await expect(report).toContainText('fromJack')
  await page
    .getByRole('button', { name: 'Try the occupied primary port' })
    .click()
  await expect(report).toContainText('"rejected": "capacity"')
  await page
    .getByRole('button', { name: 'Try editing the protected link' })
    .click()
  await expect(report).toContainText('"rejected": "read-only"')
  await expect(report).toContainText('"endpoints": []')
  await page
    .getByRole('button', { name: 'Start and cancel a connection' })
    .click()
  await expect(report).toContainText('"reason": "api"')
  await page
    .getByRole('button', { name: 'Connect spare uplink to backup' })
    .click()
  await expect(report).toContainText('"committed": "create"')
  await expect(report).toContainText('backup-connection')
  await expect(report).toContainText('Fallback service')
  await page
    .getByRole('button', { name: 'Preview moving the backup link' })
    .click()
  await expect(report).toContainText('"movingEnd": "target"')
  await expect(report).toContainText('Alternate input')
  await page
    .getByRole('button', { name: 'Select backup for diagram tools' })
    .click()
  await expect(report).toContainText('"kind": "resize"')
})

test('pointer policy uses native coordinates, drag events and controlled region proposals', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=pointer-policy--inspect-gestures&viewMode=story'
  )
  const report = page.getByRole('status')
  const host = page.getByRole('region', { name: 'Pointer policy graph' })
  const box = await host.boundingBox()
  if (!box) throw new Error('The pointer-policy graph is unavailable.')
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const gateway = { x: middle.x - 92, y: middle.y }
  await page.mouse.move(gateway.x, gateway.y)
  await page.mouse.down()
  await page.mouse.move(gateway.x + 24, gateway.y + 16, { steps: 4 })
  await page.mouse.up()
  await expect(report).toContainText('"phase": "completed"')
  await expect(report).toContainText('"service": "ingress"')
  await page.keyboard.down('Shift')
  try {
    await page.mouse.move(middle.x - 150, middle.y - 65)
    await page.mouse.down()
    await page.mouse.move(middle.x + 145, middle.y + 65, { steps: 4 })
    await page.mouse.up()
  } finally {
    await page.keyboard.up('Shift')
  }
  await expect(report).toContainText('"phase": "proposed"')
  await expect(report).toContainText('"proposalSent": true')
  await page.mouse.dblclick(box.x + 35, box.y + 35)
  await expect(report).toContainText('"zoom": 1.35')
})

test('portable visuals shares a retry and distinguishes omitted and raster SVG export', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=portable-visuals--inspect-image-and-svg&viewMode=story'
  )
  const report = page.getByRole('status')
  await expect(report).toContainText(
    'Device sprite unavailable on the first attempt'
  )
  await page.getByRole('button', { name: 'Export PNG with fallback' }).click()
  await expect(report).toContainText('"assetFallbacks"')
  await page
    .getByRole('button', { name: 'Export only when images are ready' })
    .click()
  await expect(report).toContainText('rejected bitmap')
  await page.getByRole('button', { name: 'Retry shared image' }).click()
  await expect(report).toContainText('locally created Canvas')
  await expect(report).toContainText('An asset observer was isolated')
  await expect(report).toContainText('"requests": 2')
  await page
    .getByRole('button', { name: 'Export SVG with shapes only' })
    .click()
  await expect(report).toContainText('"containsRasterImages": false')
  await expect(report).toContainText('"dashedVectorRetained": true')
  await page.getByRole('button', { name: 'Export SVG with images' }).click()
  await expect(report).toContainText('"containsRasterImages": true')
  await page
    .getByRole('checkbox', { name: 'SVG link annotation', exact: true })
    .check()
  await expect(
    page.locator('svg text[aria-label="SVG link annotation"]')
  ).toBeVisible()
  await page.getByRole('button', { name: 'Remove the notes' }).click()
  await expect(report).toContainText('retired both annotation layers')
  await expect(
    page.locator('svg text[aria-label="SVG link annotation"]')
  ).toHaveCount(0)
  expect(
    JSON.parse((await report.textContent()) || '{}').retiredLayers
  ).toEqual(['HTML traffic label', 'Canvas legend'])
  await page.getByRole('button', { name: 'Release images' }).click()
  await expect(report).toContainText('"pixels": 0')
  await expect(report).toContainText('"releases": 1')
})

test('leaving the performance demo safely cancels a pending layout', async ({
  page
}) => {
  const workerAsset =
    /\/performance\/medium-graph\/assets\/force-worker-[^/]+\.js$/
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  let allowWorkerToClose = () => {}
  const waitBeforeStarting = new Promise<void>((resolve) => {
    allowWorkerToClose = resolve
  })
  await page.route(workerAsset, async (route) => {
    await waitBeforeStarting
    await route.abort().catch(() => {})
  })
  try {
    await page.goto(
      '/storybook/iframe.html?id=scale-demos--performance-medium-graph&viewMode=story'
    )
    const workerRequest = page.waitForRequest(workerAsset)
    await expect(
      page.frameLocator('iframe.catalog-frame').locator('#status')
    ).toContainText('32 nodes')
    await page.getByRole('button', { name: 'Load larger graph' }).click()
    await workerRequest
    await page.goto(
      '/storybook/iframe.html?id=start--find-a-feature&viewMode=story'
    )
    await expect(
      page.getByRole('heading', { name: 'Try a graph' })
    ).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    allowWorkerToClose()
  }
})
