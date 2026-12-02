import { expect, test } from '@playwright/test'

test('public navigation and search show Waterpipe immediately and redraw both controls', async ({
  page
}) => {
  await page.goto('/storybook/?path=/story/visuals-demos--vanilla-waterpipe')
  const preview = page.frameLocator('#storybook-preview-iframe')
  const graph = preview.getByRole('group', {
    name: 'Interactive Waterpipe graph'
  })
  const canvas = graph.locator('canvas').first()
  await expect(canvas).toBeVisible()
  await expect(preview.locator('iframe')).toHaveCount(0)
  const pixels = () =>
    canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL())
  const initial = await pixels()
  await preview.getByRole('slider', { name: /^Utilization/ }).press('End')
  await expect(preview.getByLabel('Orders to Payments utilization')).toHaveText(
    '100%'
  )
  await expect.poll(pixels).not.toBe(initial)
  const full = await pixels()
  await preview.getByRole('slider', { name: /Maximum width/ }).press('End')
  await expect.poll(pixels).not.toBe(full)
  await preview.getByLabel('Utilization property').selectOption('forecast')
  await expect(preview.getByLabel('Orders to Payments utilization')).toHaveText(
    '40%'
  )
  await preview.getByRole('button', { name: 'Reset graph' }).click()
  await expect(preview.getByLabel('Orders to Payments utilization')).toHaveText(
    '72%'
  )
})

test('changing live stories replaces the previous embedded document', async ({
  page
}) => {
  await page.goto(
    '/storybook/?path=/story/visuals-demos--vanilla-network-topology'
  )
  const preview = page.frameLocator('#storybook-preview-iframe')
  await expect(
    preview.frameLocator('iframe.catalog-frame').locator('canvas').first()
  ).toBeVisible()
  const iframe = await preview.locator('iframe.catalog-frame').elementHandle()
  const retired = await iframe?.contentFrame()
  await page.getByRole('link', { name: 'Try a graph', exact: true }).click()
  await expect(
    preview
      .getByRole('group', { name: 'Interactive service graph' })
      .locator('canvas')
  ).toBeVisible()
  await expect.poll(() => retired?.isDetached()).toBe(true)
  await expect(preview.locator('iframe.catalog-frame')).toHaveCount(0)
})

test('public navigation and search leave graph space ahead of each long demo', async ({
  page
}) => {
  const examples = [
    'visuals-demos--vanilla-layout-geometry',
    'visuals-demos--vanilla-edge-bundling',
    'explore-demos--react-explorer',
    'explore-demos--react-geographic-infrastructure',
    'visuals-demos--vanilla-obstacle-routing',
    'visuals-demos--vanilla-structural-layouts',
    'visuals-demos--vanilla-layers'
  ]
  for (const id of examples) {
    await page.goto('/storybook/?path=/story/' + id)
    const preview = page.frameLocator('#storybook-preview-iframe')
    const frame = preview.locator('iframe.catalog-frame')
    const graph = frame.contentFrame().locator('canvas').first()
    await expect(graph).toBeVisible()
    const canvasBox = await graph.boundingBox()
    const demoBox = await frame.boundingBox()
    const previewBox = await page
      .locator('#storybook-preview-iframe')
      .boundingBox()
    if (!canvasBox || !demoBox || !previewBox)
      throw new Error('Graph or iframe did not mount for ' + id)
    const available =
      Math.min(
        canvasBox.y + canvasBox.height,
        demoBox.y + demoBox.height,
        previewBox.y + previewBox.height
      ) - canvasBox.y
    expect(available, id).toBeGreaterThanOrEqual(120)
    if (id === 'explore-demos--react-explorer') {
      const embedded = frame.contentFrame()
      await embedded
        .getByRole('navigation', { name: 'Showcase datasets' })
        .getByRole('link', { name: /workspace showcase/i })
        .click()
      await expect(embedded.locator('html')).toHaveAttribute(
        'data-storybook-embed',
        'explorer'
      )
      await expect(graph).toBeVisible()
    }
  }
})

test('public navigation and search find real features under plain and previous names', async ({
  page
}) => {
  await page.goto('/storybook/')
  const preview = page.frameLocator('#storybook-preview-iframe')
  const search = preview.getByRole('searchbox', {
    name: 'Search examples by task or feature'
  })
  const lookup = [
    [
      'edge width',
      'Show how busy a link is',
      'visuals-demos--vanilla-waterpipe'
    ],
    [
      'Kantenbreite',
      'Show how busy a link is',
      'visuals-demos--vanilla-waterpipe'
    ],
    [
      'Waterpipe · Network Utilization',
      'Show how busy a link is',
      'visuals-demos--vanilla-waterpipe'
    ],
    [
      'HTML-Knoten',
      'Use editable HTML cards as nodes',
      'visuals-demos--react-html-nodes'
    ],
    [
      'node badges',
      'Give nodes shapes, icons and badges',
      'visuals-demos--vanilla-node-shapes'
    ],
    [
      'Kante umhängen',
      'Connect ports and reconnect edges',
      'edit-demos--vanilla-edge-editing'
    ],
    [
      'MiniMap',
      'Change how a minimap shows nodes',
      'visuals-demos--react-minimap-appearance'
    ]
  ]
  for (const [query, title, id] of lookup) {
    await search.fill(query)
    await expect(
      preview.getByRole('link', { name: title, exact: true })
    ).toHaveAttribute('href', './?path=/story/' + id)
  }
  await search.fill('node badges')
  await expect(
    preview.getByRole('link', { name: 'Show how busy a link is', exact: true })
  ).toHaveCount(0)
  await search.fill('Measure HTML node cards and release their geometry')
  await expect(
    preview.getByRole('link', {
      name: 'See how HTML node cards are measured',
      exact: true
    })
  ).toBeVisible()

  await page.goto('/storybook/?path=/story/visuals-demos--vanilla-node-shapes')
  const title = 'Give nodes shapes, icons and badges'
  await expect(
    preview.getByRole('heading', { name: title, exact: true })
  ).toBeVisible()
  const example = preview.frameLocator('iframe.catalog-frame')
  const canvas = example.locator('canvas').first()
  await expect(canvas).toBeVisible()
  await expect(
    example.getByRole('heading', { name: 'Node Shapes', exact: true })
  ).toHaveCount(0)
  const pixels = () =>
    canvas.evaluate((node: HTMLCanvasElement) => node.toDataURL())
  const initial = await pixels()
  await example
    .getByRole('button', { name: 'Custom visuals', exact: true })
    .click()
  await expect.poll(pixels).not.toBe(initial)

  await page.goto('/storybook/?path=/story/edit-demos--vanilla-edge-editing')
  const heading = preview.getByRole('heading', {
    name: 'Connect ports and reconnect edges'
  })
  await expect(heading).toBeVisible()
  expect(
    await heading.evaluate(
      (element) => element.scrollWidth <= element.clientWidth
    )
  ).toBe(true)
  await expect(
    preview
      .frameLocator('iframe.catalog-frame')
      .getByRole('button', { name: 'Turn on edit mode' })
  ).toBeVisible()
})
