#!/usr/bin/env node
// Captures the app pictures of Home and the gallery in light and dark:
// examples/gallery/showcase/<id>-{light,dark}.webp, 1200 × 750.
//
// Usage (against an assembled site, e.g. `pnpm site:build` then
// `pnpm exec vite preview --outDir dist/site --port 4321`):
//
//   node scripts/capture-showcase.mjs [--base http://127.0.0.1:4321] [id ...]
//
// The pictures are shown 350 to 630 px wide, so every app is captured in a
// small window, without the site's own header, hint and footer, and in a state
// that shows its purpose. Add a recipe when the start state is not the best one.
// Set GRAPHORA_CHROMIUM when the pinned Playwright browser is not installed.

/* global console, window, document, Event, addEventListener, Image, OffscreenCanvas, btoa -- page.evaluate bodies run in the browser */
import { Buffer } from 'node:buffer'
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { URL } from 'node:url'
import { chromium } from '@playwright/test'

const WIDTH = 1200
const HEIGHT = 750
const root = new URL('..', import.meta.url)
const readJson = async (file) =>
  JSON.parse(await readFile(new URL(file, root), 'utf8'))

const args = process.argv.slice(2)
let base = 'http://127.0.0.1:4321'
const ids = []
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--base') base = args[++index]
  else ids.push(args[index])
}

// Parts that the published site adds around a demo.
const siteFrame =
  '.example-introduction, .chapter-footer, .tour-step { display: none !important }'

async function zoom(page, x, y, steps) {
  await page.mouse.move(x, y)
  for (let step = 0; step < Math.abs(steps); step += 1) {
    await page.mouse.wheel(0, steps > 0 ? -60 : 60)
    await page.waitForTimeout(120)
  }
  await page.mouse.move(0, 0)
}

// Works for controls that the recipe's own css hides.
const press = (page, selector) =>
  page.locator(selector).evaluate((button) => button.click())

const recipes = {
  // The failing path from the shop to the payment provider.
  'react-service-map': {
    width: 1040,
    css: `.app { height: 100vh; border: 0; grid-template-columns: minmax(0, 1fr) 330px }
      .top { display: none !important }`,
    ready: (page) => zoom(page, 40, 200, 2)
  },
  'react-npm-explorer': {
    width: 1040,
    css: `.app { grid-template-columns: minmax(0, 1fr) 320px }`,
    ready: (page) => zoom(page, 350, 380, 1)
  },
  'react-repo-map': {
    width: 1040,
    css: `.app { grid-template-columns: minmax(0, 1fr) 320px }`
  },
  // The finished run with its two subagents.
  'react-agent-replay': {
    width: 1040,
    css: `.app { grid-template-columns: minmax(0, 1fr) 320px } .follow { display: none }`,
    async ready(page) {
      const position = page.locator('.track .range')
      await position.focus()
      await position.press('End')
      await position.blur()
      await page.waitForTimeout(1500)
      await zoom(page, 360, 325, 2)
    }
  },
  // The traced money from the alert to the ways out of the bank.
  'react-fraud-investigation': {
    width: 1040,
    css: `.app { grid-template-columns: minmax(0, 1fr) 300px; grid-template-areas: 'top top' 'stage side' }
      .sidebar { display: none }`,
    ready: (page) =>
      page.getByRole('button', { name: 'Follow the money' }).click()
  },
  'react-knowledge-graph': {
    width: 944,
    css: `.app { height: 100vh; grid-template-columns: 170px minmax(0, 1fr) 250px }`
  },
  // From top to bottom the sample fills the whole stage.
  playground: {
    width: 1040,
    css: `.app { grid-template-columns: 350px minmax(0, 1fr) }`,
    async ready(page) {
      await page.getByRole('tab', { name: 'Look' }).click()
      await page.getByText('Top to bottom', { exact: true }).click()
      await page.getByRole('tab', { name: 'Data' }).click()
    }
  },
  // The road from the depot to the hub is closed. The route goes south.
  'vanilla-what-if': {
    width: 1040,
    css: `body { background: #0b1322 } main { padding: 0; max-width: none }
      #service-platform { display: none }`,
    ready: (page) =>
      page.getByText('Disable S → A', { exact: true }).last().click()
  },
  // Leaf C and everything that hangs on it.
  'vanilla-spatial': {
    width: 880,
    css: `main > :not(.layout) { position: absolute; left: -9999px }
      main { max-width: none; margin: 0; padding: 0 }
      .layout { display: block } aside { display: none }
      .stage { height: 100vh } #spatial { border: 0; border-radius: 0 }`,
    async ready(page) {
      await press(page, '#device-list button >> text="Leaf C"')
      await press(page, '#dependents')
      await press(page, '#fit')
      await zoom(page, 800, 400, 2)
    }
  },
  'react-explorer': {
    width: 960,
    css: `body { padding: 0 } .explorer-header, [aria-label='Continue exploring'] { display: none !important }`,
    async ready(page) {
      const toggle = page.locator('.path-tools summary')
      await toggle.click()
      await page.getByLabel('Path target').selectOption('payments')
      await page.getByRole('button', { name: 'Show directed path' }).click()
      await toggle.click()
    }
  },
  'vanilla-waterpipe': {
    width: 760,
    css: `main > header, main section > p, .controls, .graph-tools { display: none !important }
      main { max-width: none; margin: 0; padding: 0 }
      main section { border: 0; border-radius: 0 }
      #graph { height: 100vh !important }`,
    async ready(page) {
      await page.locator('#link').evaluate((select) => {
        select.value = 'wan'
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await page.locator('#utilization').evaluate((input) => {
        input.value = '55'
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await page.evaluate(() =>
        window.waterpipeDemo.moveNode('core', -10, -150)
      )
      await press(page, '#fit')
    }
  }
}
const { examples } = await readJson('examples/manifest.json')
const showcase = (await readJson('examples/gallery/showcase.json')).filter(
  ({ id }) => !ids.length || ids.includes(id)
)
const unknown = ids.filter((id) => !showcase.some((entry) => entry.id === id))
if (unknown.length)
  throw new Error('Not in examples/gallery/showcase.json: ' + unknown.join())

async function stableShot(page) {
  let previous
  for (const deadline = Date.now() + 15_000; ;) {
    const shot = await page.screenshot({ animations: 'disabled' })
    if (previous?.equals(shot) || Date.now() > deadline) return shot
    previous = shot
    await page.waitForTimeout(400)
  }
}

async function toWebp(page, png) {
  const data = await page.evaluate(
    async ({ src, WIDTH, HEIGHT }) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = new OffscreenCanvas(WIDTH, HEIGHT)
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, WIDTH, HEIGHT)
      const blob = await canvas.convertToBlob({
        type: 'image/webp',
        quality: 0.88
      })
      let binary = ''
      for (const byte of new Uint8Array(await blob.arrayBuffer()))
        binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    { src: 'data:image/png;base64,' + png.toString('base64'), WIDTH, HEIGHT }
  )
  return Buffer.from(data, 'base64')
}

const browser = await chromium.launch({
  executablePath: process.env.GRAPHORA_CHROMIUM || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
})
const composer = await browser.newPage()
let failed = 0
for (const { id, href } of showcase) {
  const { width = 1040, css = '', ready } = recipes[id] ?? {}
  const target = href ?? examples.find((entry) => entry.id === id)?.previewPath
  for (const mode of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width, height: Math.round((width * HEIGHT) / WIDTH) },
      deviceScaleFactor: WIDTH / width,
      colorScheme: mode,
      reducedMotion: 'reduce'
    })
    try {
      const page = await context.newPage()
      await page.addInitScript((content) => {
        addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style')
          style.textContent = content
          document.head.append(style)
        })
      }, siteFrame + css)
      const response = await page.goto(new URL(target, base + '/gallery/').href)
      if (!response?.ok()) throw new Error(`HTTP ${response?.status()}`)
      await page.locator('canvas').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1200)
      await ready?.(page)
      await page.waitForTimeout(500)
      const webp = await toWebp(composer, await stableShot(page))
      await writeFile(
        new URL(`examples/gallery/showcase/${id}-${mode}.webp`, root),
        webp
      )
      console.log(`${id} ${mode} (${webp.length} bytes)`)
    } catch (error) {
      failed += 1
      console.error(`${id} ${mode}: ${error.message}`)
    }
    await context.close()
  }
}
await browser.close()
if (failed) process.exitCode = 1
