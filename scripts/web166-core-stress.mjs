/* global document, location, innerWidth, innerHeight, devicePixelRatio, outerWidth, outerHeight, scrollX, getComputedStyle, localStorage, chrome */
// Manual local diagnostic: deliberately outside the default e2e/CI matrix.
import { chromium, expect } from '@playwright/test'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import process from 'node:process'
import console from 'node:console'
import { URL } from 'node:url'

const base = process.env.GRAPHORA_BASE_URL
assert(
  base && ['127.0.0.1', 'localhost'].includes(new URL(base).hostname),
  'An explicit loopback GRAPHORA_BASE_URL for an existing immutable artifact is required'
)
const out = process.env.GRAPHORA_STRESS_EVIDENCE
assert(out, 'GRAPHORA_STRESS_EVIDENCE is required')
await mkdir(out, { recursive: true })
const profile = await mkdtemp(join(tmpdir(), 'graphora-web166-owned-'))
const executablePath = process.env.GRAPHORA_CHROMIUM
assert(
  executablePath,
  'GRAPHORA_CHROMIUM must name the installed full Chromium'
)
const options = {
  executablePath,
  headless: true,
  viewport: null,
  args: ['--no-sandbox', '--window-size=1280,960'],
  colorScheme: 'light'
}
const context = await chromium.launchPersistentContext(profile, options)
context.setDefaultTimeout(8000)
const report = {
  profile,
  options,
  base,
  browser: context.browser()?.version(),
  cases: []
}
const save = () =>
  writeFile(join(out, 'results.json'), JSON.stringify(report, null, 2))

async function metrics(page) {
  return page.evaluate(() => {
    const rect = (e) => {
      const r = e.getBoundingClientRect()
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom
      }
    }
    return {
      url: location.href,
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      outerWidth,
      outerHeight,
      scrollX,
      documentWidth: document.documentElement.scrollWidth,
      theme: document.documentElement.className,
      controls: [...document.querySelectorAll('button,input,select,summary')]
        .filter((e) => e.getClientRects().length)
        .map((e) => ({
          tag: e.tagName,
          name:
            e.getAttribute('aria-label') ||
            e.textContent?.trim().slice(0, 140) ||
            e.id,
          rect: rect(e),
          disabled: !!e.disabled
        })),
      canvases: [...document.querySelectorAll('canvas')].map((e) => ({
        rect: rect(e),
        parent: rect(e.parentElement),
        pixels: [e.width, e.height]
      })),
      fonts: [...document.fonts].map((f) => ({
        family: f.family,
        status: f.status
      })),
      family: getComputedStyle(document.body).fontFamily,
      escaped: [
        ...document.querySelectorAll(
          '.mapping > label,.mapping select,.path-tools,.path-tools-popover,.toolbar,.graph-frame,.table-scroll'
        )
      ].map((e) => ({
        tag: e.tagName,
        class: e.className,
        rect: rect(e),
        scrollWidth: e.scrollWidth,
        clientWidth: e.clientWidth
      })),
      overflowElements: [...document.querySelectorAll('body *')]
        .filter(
          (e) =>
            e.getClientRects().length &&
            e.scrollWidth > e.clientWidth + 1 &&
            ['auto', 'scroll'].includes(getComputedStyle(e).overflowX)
        )
        .map((e) => {
          const old = e.scrollLeft
          e.scrollLeft = e.scrollWidth
          const actual = e.scrollLeft
          e.scrollLeft = old
          return {
            tag: e.tagName,
            class: e.className,
            width: e.clientWidth,
            scrollWidth: e.scrollWidth,
            scrollLeft: actual,
            rect: rect(e)
          }
        })
    }
  })
}
async function fonts(page) {
  const session = await context.newCDPSession(page)
  await session.send('DOM.enable')
  await session.send('CSS.enable')
  const { root } = await session.send('DOM.getDocument')
  const { nodeId } = await session.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: 'h1'
  })
  const result = await session.send('CSS.getPlatformFontsForNode', { nodeId })
  await session.detach()
  return result
}
async function reach(locator) {
  await locator.scrollIntoViewIfNeeded()
  await locator.click({ trial: true })
  return locator.boundingBox()
}
async function prepare(page, surface, r) {
  if (surface === 'gallery') {
    await expect(page.locator('#example-search')).toBeVisible()
    await page.locator('#example-search').fill('documentation references')
    r.actions = { reset: await reach(page.locator('#example-reset')) }
    await page.locator('#example-reset').click()
  } else if (surface === 'csv') {
    await expect(page.locator('#status')).toContainText('Imported 3 nodes')
    const label =
      'CustomerPaymentsReconciliationAndInternationalSettlementService'.repeat(
        3
      )
    const column = 'public_synthetic_long_label_column_for_responsive_stress'
    await page.locator('#nodes').fill(`id,${column}\na,${label}\nb,Worker`)
    await page.locator('#edges').fill('source,target\na,b')
    await page
      .getByRole('button', { name: 'Read columns', exact: true })
      .click()
    await page
      .getByRole('combobox', { name: 'Node label', exact: true })
      .selectOption(column)
    await page
      .getByRole('button', { name: 'Import graph', exact: true })
      .click()
    await expect(page.locator('#status')).toContainText('Imported 2 nodes')
    r.fixture = {
      synthetic: true,
      label,
      column,
      publicFlow:
        'Node table -> Read columns -> Node label mapping -> Import graph'
    }
    r.actions = {
      import: await reach(
        page.getByRole('button', { name: 'Import graph', exact: true })
      ),
      copy: await reach(page.locator('#copy'))
    }
  } else if (surface === 'explorer') {
    await expect(page.locator('canvas')).toBeVisible()
    await page
      .getByRole('link', { name: 'Real workspace showcase', exact: true })
      .click()
    await page
      .getByLabel('Find a component', { exact: true })
      .fill('@graphspotlight/react')
    await page
      .locator('.component-list')
      .getByRole('button', {
        name: '@graphspotlight/react Package',
        exact: true
      })
      .click()
    await page
      .getByRole('button', {
        name: 'Inspect connection to @graphspotlight/engine',
        exact: true
      })
      .click()
    await expect(page.getByLabel('Selection details')).toContainText(
      '@graphspotlight/react declares @graphspotlight/engine'
    )
    r.actions = {
      inspect: await reach(
        page.getByRole('button', {
          name: 'Inspect @graphspotlight/engine',
          exact: true
        })
      ),
      fit: await reach(
        page.getByRole('button', { name: 'Fit graph', exact: true })
      )
    }
    r.beforePath = await metrics(page)
    await page.getByText('Trace a path', { exact: true }).click()
    await page
      .getByRole('button', { name: 'Show directed path', exact: true })
      .click()
    r.fixture = {
      synthetic: false,
      dataset: 'shipped real workspace',
      connection: '@graphspotlight/react -> @graphspotlight/engine'
    }
  } else {
    await expect(page.locator('.VPContent')).toBeVisible()
    const menu = page.locator('.VPNavBarHamburger')
    if (await menu.isVisible()) {
      await menu.click()
      r.menu = await metrics(page)
      await menu.click()
    }
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    const search = page.locator('input').filter({ visible: true })
    await search.first().fill('incremental layout')
    r.search = await metrics(page)
    await page.keyboard.press('Escape')
    const code = page.locator('.vp-doc pre').first()
    if (await code.count()) await code.scrollIntoViewIfNeeded()
    r.actions = {
      search: await reach(
        page.getByRole('button', { name: 'Search', exact: true })
      )
    }
  }
}
const surfaces = {
  gallery: '/gallery/',
  csv: '/vanilla/csv-import/',
  explorer: '/react/explorer/',
  docs: '/docs/guides/csv-import.html'
}
try {
  if (!['zoom', 'docs'].includes(process.env.GRAPHORA_STRESS_PART)) {
    for (const width of [320, 390, 768, 1280, 1440])
      for (const [surface, path] of Object.entries(surfaces)) {
        if (
          process.env.GRAPHORA_STRESS_FILTER &&
          !process.env.GRAPHORA_STRESS_FILTER.split(',').includes(
            `${surface}:${width}`
          )
        )
          continue
        const r = {
          surface,
          width,
          condition:
            'font requests aborted before navigation; real supported content flows'
        }
        report.cases.push(r)
        const page = await context.newPage()
        await page.setViewportSize({ width, height: 960 })
        r.fontRequests = []
        r.fontFailures = []
        page.on('requestfailed', (req) => {
          if (req.resourceType() === 'font')
            r.fontFailures.push({ url: req.url(), error: req.failure() })
        })
        await page.route('**/*', async (route) => {
          if (route.request().resourceType() === 'font') {
            r.fontRequests.push(route.request().url())
            await route.abort('failed')
          } else await route.continue()
        })
        try {
          await page.goto(new URL(path, base).href)
          await prepare(page, surface, r)
          await page.evaluate(() => document.fonts.ready)
          r.metrics = await metrics(page)
          r.platformFonts = await fonts(page)
          assert(
            r.metrics.documentWidth <= r.metrics.width,
            'outer horizontal overflow'
          )
          if (surface === 'docs')
            assert(
              r.fontRequests.length > 0 && r.fontFailures.length > 0,
              'actual Docs font request must fail'
            )
          for (const scroller of r.metrics.overflowElements)
            assert(
              scroller.scrollLeft > 0,
              'local overflow must actually scroll'
            )
          r.status = 'pass'
        } catch (error) {
          r.status = 'fail'
          r.error = String(error)
          r.metrics = await metrics(page).catch(() => null)
        }
        await page
          .screenshot({
            path: join(out, `${surface}-${width}.png`),
            fullPage: true
          })
          .catch(() => {})
        await save()
        console.log(surface, width, r.status, r.error ?? '')
        await page.close()
      }
  }
  if (!['matrix', 'zoom'].includes(process.env.GRAPHORA_STRESS_PART)) {
    const r = { surface: 'docs-native-appearance', observations: [] }
    report.cases.push(r)
    const page = await context.newPage()
    await page.setViewportSize({ width: 1280, height: 960 })
    const dark = () =>
      page.locator('html').evaluate((e) => e.classList.contains('dark'))
    const record = async (name) =>
      r.observations.push({
        name,
        dark: await dark(),
        stored: await page.evaluate(() =>
          localStorage.getItem('vitepress-theme-appearance')
        ),
        metrics: await metrics(page)
      })
    try {
      await page.goto(new URL('/docs/', base).href)
      await page.evaluate(() =>
        localStorage.removeItem('vitepress-theme-appearance')
      )
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.reload()
      await expect.poll(dark).toBe(true)
      await record('System dark, no stored preference')
      await page.emulateMedia({ colorScheme: 'light' })
      await expect.poll(dark).toBe(false)
      await record('System follows light')
      await page.locator('.VPSwitchAppearance:visible').click()
      await expect.poll(dark).toBe(true)
      await record('manual dark')
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.emulateMedia({ colorScheme: 'light' })
      await expect.poll(dark).toBe(true)
      await page.reload()
      await expect.poll(dark).toBe(true)
      await record('manual dark ignores OS light and survives reload')
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect(page.locator('.VPSwitchAppearance:visible')).toHaveAttribute(
        'title',
        'Use light theme'
      )
      await page.locator('.VPSwitchAppearance:visible').click()
      await expect.poll(dark).toBe(false)
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.reload()
      await expect.poll(dark).toBe(false)
      await record('manual light ignores OS dark and survives reload')
      // Abort external application scripts before navigation. Native inline head
      // bootstrap is retained; this tests cold early content, not first paint.
      await page.route('**/*', (route) =>
        route.request().resourceType() === 'script'
          ? route.abort('failed')
          : route.continue()
      )
      await page.reload()
      await expect.poll(dark).toBe(false)
      await record('cold app scripts blocked, saved light, OS dark')
      await page.screenshot({
        path: join(out, 'docs-cold-saved-light.png'),
        fullPage: true
      })
      await page.evaluate(() =>
        localStorage.removeItem('vitepress-theme-appearance')
      )
      await page.reload()
      await expect.poll(dark).toBe(true)
      await record('cold app scripts blocked, System dark')
      await page.screenshot({
        path: join(out, 'docs-cold-system-dark.png'),
        fullPage: true
      })
      r.status = 'pass'
    } catch (error) {
      r.status = 'fail'
      r.error = String(error)
    }
    await page.close()
    await save()
  }
  // Native browser Settings API in its privileged browser page, never pageScale/CSS/DPR emulation.
  if (!['matrix', 'docs'].includes(process.env.GRAPHORA_STRESS_PART)) {
    const page = await context.newPage()
    await page.goto(new URL('/gallery/', base).href)
    const r = { surface: 'native-browser-zoom', before: await metrics(page) }
    report.cases.push(r)
    const settings = await context.newPage()
    await settings.goto('chrome://settings/appearance')
    try {
      await settings.waitForFunction(
        () => !!chrome.settingsPrivate?.getDefaultZoom
      )
      r.beforeSetting = await settings.evaluate(
        () =>
          new Promise((resolve) =>
            chrome.settingsPrivate.getDefaultZoom(resolve)
          )
      )
      await settings.evaluate(() => chrome.settingsPrivate.setDefaultZoom(2))
      r.afterSetting = await settings.evaluate(
        () =>
          new Promise((resolve) =>
            chrome.settingsPrivate.getDefaultZoom(resolve)
          )
      )
      await settings
        .getByText('Page zoom', { exact: true })
        .scrollIntoViewIfNeeded()
      r.zoomControls = await settings.locator('select').evaluateAll((es) =>
        es.map((e) => ({
          value: e.value,
          selected: e.selectedOptions[0]?.textContent
        }))
      )
      await settings.screenshot({
        path: join(out, 'native-settings-200.png'),
        fullPage: true
      })
      await page.reload()
      r.after = await metrics(page)
      assert.equal(r.afterSetting, 2)
      assert(
        r.after.width < r.before.width * 0.6 &&
          r.after.dpr > r.before.dpr * 1.9,
        'native setting must change actual CSS viewport and DPR'
      )
      r.status = 'native zoom verified'
      for (const [surface, path] of Object.entries(surfaces)) {
        const z = {
          surface,
          condition:
            'native browser default zoom 200%, viewport:null, original window 1280x960'
        }
        report.cases.push(z)
        try {
          await page.goto(new URL(path, base).href)
          await prepare(page, surface, z)
          z.metrics = await metrics(page)
          assert(
            z.metrics.documentWidth <= z.metrics.width,
            'outer horizontal overflow'
          )
          z.status = 'pass'
        } catch (error) {
          z.status = 'fail'
          z.error = String(error)
          z.metrics = await metrics(page).catch(() => null)
        }
        await page.screenshot({
          path: join(out, `native200-${surface}.png`),
          fullPage: true
        })
        await save()
      }
    } catch (error) {
      r.status = 'unavailable'
      r.error = String(error)
    }
    await save()
  }
} finally {
  await save()
  await context.close()
}
console.log('Evidence:', out)
if (report.cases.some((r) => r.status === 'fail')) process.exitCode = 1
