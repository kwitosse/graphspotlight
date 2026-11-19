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
      canvasCount: globalThis.document.querySelectorAll('canvas').length,
      canvasId: canvas?.dataset.nativeCacheCanvas,
      ready: globalThis.document.querySelector('#hero-graph')?.dataset.ready,
      theme: root.dataset.graphoraTheme,
      appearance: globalThis.document.querySelector('#appearance')?.value,
      background: globalThis.getComputedStyle(root).backgroundColor,
      canvasBackground: canvas
        ? Array.from(canvas.getContext('2d').getImageData(0, 0, 1, 1).data)
        : null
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
    .poll(async () => (await snapshot()).canvasBackground)
    .toEqual(mode === 'dark' ? [23, 29, 41, 255] : [244, 244, 241, 255])
}

async function heroSelection() {
  const canvas = page.locator('#hero-graph canvas')
  await canvas.click({ position: { x: 5, y: 5 } })
  await page.mouse.move(0, 0)
  const orangePixels = () =>
    canvas.evaluate((element) => {
      const data = element
        .getContext('2d')
        .getImageData(0, 0, element.width, element.height).data
      let count = 0
      for (let index = 0; index < data.length; index += 4)
        if (
          data[index] === 217 &&
          data[index + 1] === 119 &&
          data[index + 2] === 6
        )
          count++
      return count
    })
  const point = await canvas.evaluate((element) => {
    const data = element
      .getContext('2d')
      .getImageData(0, 0, element.width, element.height).data
    const fill = (offset) =>
      data[offset] === 49 && data[offset + 1] === 44 && data[offset + 2] === 133
    for (let index = 0; index < data.length; index += 4)
      if (
        fill(index) &&
        [-4, 0, 4].every((dy) =>
          [-4, 0, 4].every((dx) => fill(index + (dy * element.width + dx) * 4))
        )
      )
        return {
          x:
            (((index / 4) % element.width) * element.clientWidth) /
            element.width,
          y:
            (Math.floor(index / 4 / element.width) * element.clientHeight) /
            element.height
        }
    throw new Error('Actual purple hero node is absent.')
  })
  const before = await orangePixels()
  await canvas.click({ position: point })
  await page.mouse.move(0, 0)
  await expect.poll(orangePixels).toBeGreaterThan(before + 100)
  return { point, before, after: await orangePixels() }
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
  await page.goto(new URL('/gallery/', baseUrl).href)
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
            canvasCount: globalThis.document.querySelectorAll('canvas').length
          })
      )
    })
  }, eventPrefix)
  await setAppearance('light')
  const original = await snapshot()
  result.before = original
  result.initialSelection = await heroSelection()
  assert.equal(original.canvasCount, 1)
  for (const mode of ['dark', 'light']) {
    await page
      .locator('[data-example-id="react-explorer"]')
      .getByRole('link', { name: /^Open example:/ })
      .click()
    await expect(page.locator('canvas')).toBeVisible()
    await page.goBack({ waitUntil: 'commit' })
    // Cached documents have no new load event. Observe their native receipt.
    await expect
      .poll(() =>
        page.evaluate(
          () => globalThis.document.documentElement.dataset.nativeCachePersisted
        )
      )
      .toBe('true')
    assert.equal(new URL(page.url()).pathname, '/gallery/')
    const returned = await snapshot()
    const visit = { returned }
    result.visits.push(visit)
    assert.equal(returned.documentId, original.documentId)
    assert.equal(returned.canvasId, original.canvasId)
    assert.equal(returned.canvasCount, 1)
    await setAppearance(mode)
    visit.afterAppearance = await snapshot()
    visit.selection = await heroSelection()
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
