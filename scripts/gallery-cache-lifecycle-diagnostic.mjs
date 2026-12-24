import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { URL } from 'node:url'
import { chromium, expect } from '@playwright/test'

// Manual native consumer: no build, server, CI dispatch or cache eligibility fix.
const baseUrl = process.env.GRAPHORA_BASE_URL
const output = process.env.GRAPHORA_NATIVE_CACHE_EVIDENCE
if (!baseUrl || !output)
  throw new Error('Set GRAPHORA_BASE_URL and GRAPHORA_NATIVE_CACHE_EVIDENCE.')
await mkdir(output, { recursive: true })
const profile = await mkdtemp(path.join(tmpdir(), 'graphora-gallery-cache-'))
const executablePath =
  process.env.GRAPHORA_CHROMIUM_EXECUTABLE ?? chromium.executablePath()
const ignoreDefaultArgs = ['--disable-back-forward-cache']
const result = {
  environment: {
    baseUrl,
    executablePath,
    profile,
    ignoreDefaultArgs,
    headless: true,
    sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8'
    }).trim(),
    sourceDirty: Boolean(
      execFileSync('git', ['status', '--porcelain'], {
        encoding: 'utf8'
      }).trim()
    )
  },
  events: [],
  visits: [],
  errors: [],
  limitations:
    'Manual actual-cache diagnostic; no cache hit-rate or eligibility guarantee, internal engine count or discarded-document heap proof.'
}
const eventPrefix = 'graphora-native-cache:'
let context
let page
let failure

async function snapshot() {
  return page.evaluate(() => {
    const canvas = globalThis.document.querySelector('#hero-graph canvas')
    const root = globalThis.document.documentElement
    return {
      url: globalThis.location.href,
      documentId: root.dataset.nativeCacheDocument,
      persisted: root.dataset.nativeCachePersisted,
      canvasCount:
        globalThis.document.querySelectorAll('#hero-graph canvas').length,
      canvasId: canvas?.dataset.nativeCacheCanvas,
      ready: globalThis.document.querySelector('#hero-graph')?.dataset.ready,
      theme: root.dataset.graphoraTheme,
      appearance: globalThis.document.querySelector('#appearance')?.value,
      stage: globalThis.getComputedStyle(
        globalThis.document.querySelector('.hero')
      ).backgroundColor,
      selected: globalThis.document.querySelector('#hero-name')?.textContent
    }
  })
}

async function setAppearance(mode) {
  await page
    .getByLabel('Appearance', { exact: true })
    .selectOption(mode, { noWaitAfter: true })
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    mode
  )
  await expect
    .poll(async () => (await snapshot()).stage)
    .toBe(mode === 'dark' ? 'rgb(26, 42, 143)' : 'rgb(47, 75, 224)')
}

// The light moves only when a live engine draws the new selection.
async function heroSelection(name) {
  const canvas = page.locator('#hero-graph canvas')
  const picture = () => canvas.evaluate((element) => element.toDataURL())
  const before = await picture()
  await page.locator('#hero-find').fill(name)
  await expect(page.locator('#hero-name')).toHaveText(name)
  await expect(page.locator('#hero-way')).toHaveText(
    new RegExp('^jest → .*' + name + '$')
  )
  await expect.poll(async () => (await picture()) !== before).toBe(true)
  return name
}

try {
  context = await chromium.launchPersistentContext(profile, {
    executablePath,
    headless: true,
    ignoreDefaultArgs,
    viewport: { width: 1440, height: 1000 }
  })
  result.environment.browser = context.browser()?.version()
  await context.addInitScript((prefix) => {
    globalThis.document.addEventListener(
      'DOMContentLoaded',
      () => {
        globalThis.document.documentElement.dataset.nativeCacheDocument =
          globalThis.crypto.randomUUID()
      },
      { once: true }
    )
    globalThis.addEventListener('pageshow', (event) => {
      globalThis.document.documentElement.dataset.nativeCachePersisted = String(
        event.persisted
      )
      globalThis.console.log(
        prefix +
          JSON.stringify({
            event: 'pageshow',
            url: globalThis.location.href,
            persisted: event.persisted,
            trusted: event.isTrusted
          })
      )
    })
  }, eventPrefix)
  page = context.pages()[0]
  page.on('pageerror', (error) => result.errors.push(error.message))
  page.on('console', (message) => {
    if (message.text().startsWith(eventPrefix))
      result.events.push(JSON.parse(message.text().slice(eventPrefix.length)))
  })
  await page.goto(new URL('/', baseUrl).href)
  await expect(
    page.locator('#hero-graph[data-ready="true"] canvas')
  ).toBeVisible()
  await page.evaluate((prefix) => {
    const root = globalThis.document.documentElement
    globalThis.document.querySelector(
      '#hero-graph canvas'
    ).dataset.nativeCacheCanvas = globalThis.crypto.randomUUID()
    // Registered after the app is ready, so this sees actual host cleanup first.
    globalThis.addEventListener('pagehide', (event) => {
      globalThis.console.log(
        prefix +
          JSON.stringify({
            event: 'post-app-pagehide',
            documentId: root.dataset.nativeCacheDocument,
            persisted: event.persisted,
            trusted: event.isTrusted,
            canvasCount:
              globalThis.document.querySelectorAll('#hero-graph canvas').length
          })
      )
    })
  }, eventPrefix)
  await setAppearance('light')
  const original = await snapshot()
  result.before = original
  result.initialSelection = await heroSelection('yargs')
  assert.equal(original.canvasCount, 1)
  for (const mode of ['dark', 'light']) {
    await page
      .locator('[data-showcase="react-service-map"]')
      .getByRole('link')
      .click()
    await expect(page.locator('canvas').first()).toBeVisible()
    await page.goBack({ waitUntil: 'commit' })
    // Cached documents have no new load event. Observe their native receipt.
    await expect
      .poll(() =>
        page.evaluate(
          () => globalThis.document.documentElement.dataset.nativeCachePersisted
        )
      )
      .toBe('true')
    assert.equal(new URL(page.url()).pathname, '/')
    const returned = await snapshot()
    const visit = { returned }
    result.visits.push(visit)
    assert.equal(returned.documentId, original.documentId)
    assert.equal(returned.canvasId, original.canvasId)
    assert.equal(returned.canvasCount, 1)
    await setAppearance(mode)
    visit.afterAppearance = await snapshot()
    visit.selection = await heroSelection(mode === 'dark' ? 'chalk' : 'semver')
    await page.screenshot({
      path: path.join(output, `cached-return-${mode}.png`),
      fullPage: false
    })
  }
  await page.reload()
  await expect(
    page.locator('#hero-graph[data-ready="true"] canvas')
  ).toBeVisible()
  result.afterReload = await snapshot()
  assert.notEqual(result.afterReload.documentId, original.documentId)
  assert.equal(result.afterReload.canvasCount, 1)
  await expect
    .poll(() =>
      result.events.find(
        (event) =>
          event.event === 'post-app-pagehide' &&
          event.documentId === original.documentId &&
          !event.persisted
      )
    )
    .toMatchObject({ trusted: true, persisted: false, canvasCount: 0 })
  assert.equal(result.errors.length, 0)
  result.passed = true
} catch (error) {
  failure = error
  result.failure = { message: error.message, stack: error.stack }
} finally {
  if (page) {
    result.finalURL = page.url()
    try {
      result.finalPublicDOM = await snapshot()
      await page.screenshot({
        path: path.join(output, 'final-before-close.png'),
        timeout: 5000
      })
    } catch (error) {
      result.finalCaptureError = error.message
    }
  }
  await context?.close()
  await rm(profile, { recursive: true, force: true })
  await writeFile(
    path.join(output, 'result.json'),
    JSON.stringify(result, null, 2) + '\n'
  )
}
if (failure) throw failure
process.stdout.write(
  'Two native cached returns and normal reload cleanup passed.\n'
)
