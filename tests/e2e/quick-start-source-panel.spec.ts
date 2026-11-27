import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'

type Framework = 'vanilla' | 'react'

function sourcePath(framework: Framework, recipe = 'quick-start'): string {
  const extension = framework === 'react' ? 'tsx' : 'ts'
  return `examples/${framework}/${recipe}/src/main.${extension}`
}

function sourceText(framework: Framework, recipe?: string): string {
  return readFileSync(
    new URL(`../../${sourcePath(framework, recipe)}`, import.meta.url),
    'utf8'
  )
}

function sourceHref(revision: string, framework: Framework, recipe?: string) {
  return `/source/revisions/${revision}/${sourcePath(framework, recipe)}`
}

function archiveHref(
  revision: string,
  framework: Framework,
  recipe = 'quick-start'
) {
  return `/${framework}/${recipe}/source-${revision}.tar.gz`
}

async function siteRevision(request: APIRequestContext) {
  const response = await request.get('/revision.txt')
  expect(response.ok()).toBe(true)
  const revision = (await response.text()).trim()
  expect(revision).toMatch(/^(local|[a-f0-9]{40})$/)
  return revision
}

for (const [framework, width, touch] of [
  ['vanilla', 1440, false],
  ['react', 390, true]
] as const) {
  test(`the ${framework} starter keeps the running graph while inspecting source at ${width}px`, async ({
    browser,
    baseURL
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height: 900 },
      hasTouch: touch,
      isMobile: touch,
      permissions: ['clipboard-read', 'clipboard-write']
    })
    try {
      const page = await context.newPage()
      const revision = await siteRevision(page.request)
      const requestedSources: string[] = []
      page.on('request', (request) => {
        const pathname = new URL(request.url()).pathname
        if (pathname.startsWith('/source/')) requestedSources.push(pathname)
      })
      const other = framework === 'react' ? 'vanilla' : 'react'
      const demo = `/${framework}/quick-start/index.html`
      await page.goto(demo)
      const canvas = page.locator('canvas')
      await expect(canvas).toBeVisible()
      const mountedCanvas = await canvas.elementHandle()
      await page
        .getByRole('button', { name: 'Inspect Gateway → Orders' })
        .click()
      await page.getByRole('button', { name: 'Add Payments' }).click()
      await expect(page.locator('#updated')).toHaveText('Payments added.')
      await expect(page.locator('#clicked')).toHaveText('Gateway → Orders')
      expect(requestedSources).toEqual([])

      const panel = page.locator('.example-source-panel')
      const summary = panel.locator('summary')
      const code = panel.getByRole('textbox', { name: 'Starter source code' })
      const selector = panel.getByRole('combobox', { name: 'Framework' })
      const copy = panel.getByRole('button', { name: 'Copy source' })
      await expect(summary).toBeVisible()
      if (touch) await summary.tap()
      else await summary.press('Enter')
      await expect(code).toHaveValue(sourceText(framework))
      expect(requestedSources).toEqual([sourceHref(revision, framework)])
      await expect(
        page.getByRole('link', { name: 'View source' })
      ).toHaveAttribute('href', `${sourceHref(revision, framework)}.html`)

      if (touch) await selector.selectOption({ label: 'Vanilla' })
      else await selector.press('ArrowDown')
      await expect(code).toHaveValue(sourceText(other))
      expect(requestedSources).toEqual([
        sourceHref(revision, framework),
        sourceHref(revision, other)
      ])
      await expect(
        panel.getByRole('link', { name: 'Open raw source' })
      ).toHaveAttribute('href', sourceHref(revision, other))
      await expect(
        panel.getByRole('link', { name: 'Download complete recipe' })
      ).toHaveAttribute('href', archiveHref(revision, other))

      if (touch) await copy.tap()
      else await copy.press('Enter')
      await expect(panel.getByRole('status')).toHaveText('Source copied.')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        sourceText(other)
      )
      expect(
        await code.evaluate(
          (element: HTMLTextAreaElement) =>
            element.scrollHeight > element.clientHeight
        )
      ).toBe(true)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width + 1)

      if (touch) await summary.tap()
      else await summary.press('Enter')
      await expect(code).toBeHidden()
      await expect(page).toHaveURL(new URL(demo, baseURL).href)
      expect(
        await mountedCanvas?.evaluate((element) => element.isConnected)
      ).toBe(true)
      await expect(page.locator('#updated')).toHaveText('Payments added.')
      await expect(page.locator('#clicked')).toHaveText('Gateway → Orders')
    } finally {
      await context.close()
    }
  })
}

for (const [framework, width, touch] of [
  ['vanilla', 1440, false],
  ['react', 390, true]
] as const) {
  test(`the ${framework} First Graph keeps edited records when switching source at ${width}px`, async ({
    browser,
    baseURL,
    request
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width, height: 900 },
      hasTouch: touch,
      isMobile: touch
    })
    try {
      const page = await context.newPage()
      const revision = await siteRevision(request)
      const recipe = 'first-graph'
      const demo = `/${framework}/${recipe}/index.html`
      const other = framework === 'react' ? 'vanilla' : 'react'
      await page.goto(demo)
      const canvas = page.locator('canvas')
      await expect(canvas).toBeVisible()
      const mountedCanvas = await canvas.elementHandle()
      const records = page.getByLabel('Your service records (JSON)')
      const edited = JSON.parse(await records.inputValue())
      edited.services.push({ key: 'payments', name: 'Payments' })
      edited.dependencies.push({ from: 'orders', to: 'payments' })
      const editedText = JSON.stringify(edited, null, 2)
      await records.fill(editedText)
      const load = page.getByRole('button', { name: 'Load records' })
      if (touch) await load.tap()
      else await load.press('Enter')
      await expect(page.locator('#status')).toContainText('Loaded 4 services')

      const panel = page.locator('.example-source-panel')
      const summary = panel.locator('summary')
      const code = panel.getByRole('textbox', { name: 'Starter source code' })
      await expect(summary).toBeVisible({ timeout: 3000 })
      if (touch) await summary.tap()
      else await summary.press('Enter')
      await expect(code).toHaveValue(sourceText(framework, recipe))
      const selector = panel.getByRole('combobox', { name: 'Framework' })
      if (touch) await selector.selectOption({ label: 'Vanilla' })
      else await selector.press('ArrowDown')
      await expect(code).toHaveValue(sourceText(other, recipe))
      const archive = archiveHref(revision, other, recipe)
      await expect(
        panel.getByRole('link', { name: 'Download complete recipe' })
      ).toHaveAttribute('href', archive)
      expect((await request.get(archive)).ok()).toBe(true)

      if (touch) await summary.tap()
      else await summary.press('Enter')
      await expect(code).toBeHidden()
      await expect(page).toHaveURL(new URL(demo, baseURL).href)
      expect(
        await mountedCanvas?.evaluate((element) => element.isConnected)
      ).toBe(true)
      await expect(records).toHaveValue(editedText)
      await expect(page.locator('#status')).toContainText('Loaded 4 services')
    } finally {
      await context.close()
    }
  })
}

test('source failures retain the raw link and can be retried', async ({
  page
}) => {
  const source = sourceHref(await siteRevision(page.request), 'vanilla')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Clipboard is unavailable')
        }
      }
    })
  })
  let failedRequests = 0
  await page.route(
    `**${source}`,
    (route) => {
      expect(route.request().headers().accept).toBe('text/plain')
      if (++failedRequests === 1) return route.abort()
      return route.fulfill({
        contentType: 'text/html',
        body: '<h1>This is an HTML fallback, not source code</h1>'
      })
    },
    { times: 2 }
  )
  await page.goto('/vanilla/quick-start/index.html')
  const panel = page.locator('.example-source-panel')
  await panel.locator('summary').press('Enter')
  await expect(panel.getByRole('status')).toHaveText(
    'Unable to load source. Retry or open the raw source.'
  )
  await expect(
    panel.getByRole('link', { name: 'Open raw source' })
  ).toHaveAttribute('href', source)
  await expect(panel.getByRole('button', { name: 'Copy source' })).toBeHidden()
  const retry = panel.getByRole('button', { name: 'Retry source' })
  const code = panel.getByRole('textbox', { name: 'Starter source code' })
  await retry.press('Enter')
  await expect(retry).toBeVisible()
  expect(failedRequests).toBe(2)
  await expect(code).toBeHidden()
  await retry.press('Enter')
  await expect(code).toHaveValue(sourceText('vanilla'))
  await panel.getByRole('button', { name: 'Copy source' }).press('Enter')
  await expect(code).toBeFocused()
  expect(
    await code.evaluate((element: HTMLTextAreaElement) =>
      element.value.slice(element.selectionStart, element.selectionEnd)
    )
  ).toBe(sourceText('vanilla'))
})

test('source from another site revision is not offered for copying', async ({
  page
}) => {
  let revisionReads = 0
  await page.route('**/revision.txt', (route) =>
    ++revisionReads === 2
      ? route.fulfill({ body: 'different-revision\n' })
      : route.continue()
  )
  await page.goto('/react/quick-start/index.html')
  const panel = page.locator('.example-source-panel')
  await panel.locator('summary').press('Enter')
  await expect(panel.getByRole('status')).toHaveText(
    'The site revision could not be verified. Retry or reload the demo for matching source.'
  )
  await expect(
    panel.getByRole('textbox', { name: 'Starter source code' })
  ).toBeHidden()
  await expect(panel.getByRole('button', { name: 'Copy source' })).toBeHidden()
})

test('the source and complete-recipe links work as a native disclosure without JavaScript', async ({
  browser,
  baseURL,
  request
}) => {
  const revision = await siteRevision(request)
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false
  })
  try {
    const page = await context.newPage()
    await page.goto('/react/quick-start/index.html')
    const panel = page.locator('.example-source-panel')
    await panel.locator('summary').click()
    await expect(
      panel.getByRole('link', { name: 'Open raw source' })
    ).toHaveAttribute('href', sourceHref(revision, 'react'))
    const archive = panel.getByRole('link', {
      name: 'Download complete recipe'
    })
    await expect(archive).toBeVisible()
    await expect(archive).toHaveAttribute(
      'href',
      archiveHref(revision, 'react')
    )
  } finally {
    await context.close()
  }
})

test('native source links from a previous deployment never open the current recipe', async ({
  page,
  request
}) => {
  const revision = await siteRevision(request)
  const staleRevision =
    revision === 'a'.repeat(40) ? 'b'.repeat(40) : 'a'.repeat(40)
  const demo = '/vanilla/first-graph/index.html'
  await page.route(`**${demo}`, async (route) => {
    const response = await route.fetch()
    const html = await response.text()
    expect(html).toContain(`data-revision="${revision}"`)
    await route.fulfill({
      response,
      body: html
        .replaceAll(
          `data-revision="${revision}"`,
          `data-revision="${staleRevision}"`
        )
        .replaceAll(`/revisions/${revision}/`, `/revisions/${staleRevision}/`)
        .replaceAll(
          `source-${revision}.tar.gz`,
          `source-${staleRevision}.tar.gz`
        )
    })
  })
  await page.goto(demo)
  const panel = page.locator('.example-source-panel')
  await panel.locator('summary').press('Enter')
  await expect(panel.getByRole('status')).toContainText(
    'reload the demo for matching source'
  )
  const raw = panel.getByRole('link', { name: 'Open raw source' })
  const archive = panel.getByRole('link', { name: 'Download complete recipe' })
  const view = page.getByRole('link', { name: 'View source' })
  for (const link of [raw, archive, view]) {
    const href = await link.getAttribute('href')
    expect(href).toContain(staleRevision)
    // Do not let the preview server's HTML fallback serve a binary/text asset.
    const missing = await request.get(href!, {
      headers: { Accept: 'application/octet-stream' }
    })
    expect(missing.status()).toBe(404)
  }
  expect(
    (await request.get(sourceHref(revision, 'vanilla', 'first-graph'))).ok()
  ).toBe(true)
  expect(
    (await request.get(archiveHref(revision, 'vanilla', 'first-graph'))).ok()
  ).toBe(true)
})
