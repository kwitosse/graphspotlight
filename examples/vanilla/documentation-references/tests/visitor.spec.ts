import { expect, test } from '@playwright/test'

const linkId = 'graph-library/docs/concepts/machine-readable-docs.md:40:2'
const topicId = 'graph-library/docs/concepts/saved-views.md'

test('real question → original directed reference → source line → coupled table → reset on the same Canvas', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('#provenance')).toContainText(
    '14 actual documents · 11 authored references'
  )
  await expect(page.locator('#provenance')).toContainText('Private repository')
  const canvas = await page.locator('#graph canvas').elementHandle()
  expect(canvas).not.toBeNull()
  expect(
    await canvas!.evaluate((node) => {
      const pixels = (node as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(
          0,
          0,
          (node as HTMLCanvasElement).width,
          (node as HTMLCanvasElement).height
        ).data
      let colored = 0
      for (let i = 0; i < pixels.length; i += 4)
        if (
          pixels[i + 3] > 0 &&
          Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) -
            Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) >
            30
        )
          colored++
      return colored > 100
    })
  ).toBe(true)
  await expect(page.locator('#topic')).toHaveValue(topicId)
  const incoming = page.getByRole('list', {
    name: 'Direct incoming authored references',
    exact: true
  })
  await expect(incoming.getByRole('button')).toHaveCount(2)
  await incoming
    .getByRole('button', { name: /machine-readable-docs.md:40 → saved views/ })
    .click()
  await expect(page.locator('#details')).toContainText(
    `Original link ID: ${linkId}`
  )
  await expect(page.locator('#details')).toContainText(
    'Line 40, occurrence 2: [saved views](saved-views.md)'
  )
  await expect(page.locator('#details')).toContainText(
    `graph-library/docs/concepts/machine-readable-docs.md → ${topicId}`
  )
  await expect(page.locator('#details a')).toHaveAttribute(
    'href',
    `https://github.com/kwitosse/graph-tool-research/blob/fb0c3ec2a9322359e64ec258e88156275223ff41/graph-library/docs/concepts/machine-readable-docs.md#L40`
  )
  const table = page.getByRole('region', {
    name: 'Graph and table',
    exact: true
  })
  await expect(
    page.getByRole('button', { name: `Select edge ${linkId}`, exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('button', { name: `Focus edge ${linkId}`, exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#query').fill('machine-readable-docs.md:40:2')
  await expect(
    page
      .getByRole('list', { name: 'Document search results', exact: true })
      .getByRole('button')
  ).toHaveCount(1)
  await page
    .getByRole('searchbox', { name: 'Search source items', exact: true })
    .fill('saved-views')
  await page
    .getByRole('button', { name: 'Show search matches on graph', exact: true })
    .click()
  await expect(
    page.getByRole('button', { name: 'Clear table filter', exact: true })
  ).toBeEnabled()
  await page
    .getByRole('button', { name: `Select node ${topicId}`, exact: true })
    .click()
  await expect(page.locator('#details')).toContainText(
    `Original document ID: ${topicId}`
  )
  await expect(page.locator('#details')).toContainText('Source file SHA-256:')
  await page
    .getByRole('button', { name: 'Reset investigation', exact: true })
    .click()
  await expect(page.locator('#topic')).toHaveValue(topicId)
  await expect(page.locator('#query')).toHaveValue('')
  await expect(
    page.getByRole('searchbox', { name: 'Search source items', exact: true })
  ).toHaveValue('')
  await expect(
    page.getByRole('button', { name: 'Clear table filter', exact: true })
  ).toBeDisabled()
  await expect(page.locator('[data-summary]')).toContainText('1–25 of 25 rows.')
  await expect(page.locator('[data-summary]')).toContainText('0 selected')
  await expect(incoming.getByRole('button')).toHaveCount(2)
  await expect(page.locator('#details')).toContainText(
    'Activate a document or literal reference'
  )
  expect(
    await canvas!.evaluate(
      (node) => node === document.querySelector('#graph canvas')
    )
  ).toBe(true)
  expect(errors).toEqual([])
  // The shared presenter is mounted once at a time; reset retires its old UI only.
  await expect(table).toHaveCount(1)
  await page.screenshot({
    path: 'review-artifacts/documentation-references-2026-11-18/desktop.png',
    fullPage: false
  })
})

test('narrow source-first workflow keeps actual legend categories and visible details', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('#legend li')).toHaveCount(3)
  await expect(page.locator('#legend')).toContainText('concepts · 9 documents')
  await expect(page.locator('#legend')).toContainText(
    'getting-started · 3 documents'
  )
  await expect(page.locator('#legend')).toContainText('guides · 2 documents')
  await page
    .locator('#topic')
    .selectOption('graph-library/docs/concepts/README.md')
  await expect(page.locator('#incoming')).toContainText(
    '0 direct authored links'
  )
  await page
    .getByRole('button', { name: 'Reset investigation', exact: true })
    .click()
  await page
    .getByRole('list', {
      name: 'Direct incoming authored references',
      exact: true
    })
    .getByRole('button', { name: /README.md:25 → Saved views and navigation/ })
    .click()
  await expect(page.locator('#details')).toContainText(
    'Line 25, occurrence 1: [Saved views and navigation](saved-views.md)'
  )
  await page.locator('#details').scrollIntoViewIfNeeded()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: 'review-artifacts/documentation-references-2026-11-18/narrow-details.png',
    fullPage: false
  })
})

test('short display labels retain every document and literal reference in coupled source details', async ({
  page
}) => {
  const { default: dataset } = await import('../src/dataset.json', {
    with: { type: 'json' }
  })
  await page.goto('/')
  await expect(page.locator('[data-summary]')).toContainText('1–25 of 25 rows.')
  for (const document of dataset.documents) {
    await page
      .getByRole('button', {
        name: `Focus node ${document.id}`,
        exact: true
      })
      .click()
    const details = page.locator('#details')
    await expect(details).toContainText(document.title)
    await expect(details).toContainText(`Original document ID: ${document.id}`)
    await expect(details).toContainText(document.sha256)
  }
  for (const reference of dataset.references) {
    await page
      .getByRole('button', {
        name: `Focus edge ${reference.id}`,
        exact: true
      })
      .click()
    const details = page.locator('#details')
    await expect(details).toContainText(`Original link ID: ${reference.id}`)
    await expect(details).toContainText(
      `${reference.source} → ${reference.target}`
    )
    await expect(details).toContainText(
      `Line ${reference.line}, occurrence ${reference.ordinal}: [${reference.label}](${reference.destination})`
    )
  }
  await page.locator('#query').fill('Couple the graph and table')
  await expect(
    page
      .getByRole('list', { name: 'Document search results', exact: true })
      .getByRole('button')
  ).toHaveCount(1)
  await page
    .locator('#query')
    .fill('JSON contracts and executable documentation')
  await expect(
    page
      .getByRole('list', { name: 'Document search results', exact: true })
      .getByRole('button')
  ).toHaveCount(1)
})
