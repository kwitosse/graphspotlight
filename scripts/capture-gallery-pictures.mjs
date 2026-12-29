#!/usr/bin/env node
// Captures the pictures of diagrams and tools on the examples page in light and
// dark: examples/gallery/pictures/<story>-{light,dark}.webp, 800 × 500.
//
// Usage (against an assembled site, e.g. `pnpm site:build` then
// `pnpm exec vite preview --outDir dist/site --port 4321`):
//
//   node scripts/capture-gallery-pictures.mjs [--base http://127.0.0.1:4321] [story ...]
//
// Each picture shows only the graph of a story, without the text around it.
// Set GRAPHORA_CHROMIUM when the pinned Playwright browser is not installed.

/* global console, document -- page.evaluate bodies run in the browser */
import { readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { URL } from 'node:url'
import { chromium } from '@playwright/test'

const WIDTH = 800
const HEIGHT = 500
const root = new URL('../examples/gallery/', import.meta.url)
const args = process.argv.slice(2)
let base = 'http://127.0.0.1:4321'
const ids = []
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--base') base = args[++index]
  else ids.push(args[index])
}

const pictures = JSON.parse(
  await readFile(new URL('pictures.json', root), 'utf8')
)
const stories = [...pictures.diagrams, ...pictures.tools].map(
  ({ story }) => story
)
const unknown = ids.filter((id) => !stories.includes(id))
if (unknown.length)
  throw new Error('Not in examples/gallery/pictures.json: ' + unknown.join())

// The graph fills the window. The story's text, buttons and status line go.
const css = `
  .catalog-nav, .example-heading, .example-footer, .catalog-source,
  .example-stage .toolbar, .example-stage .status, .example-stage aside
    { display: none !important }
  .example-stage { position: fixed !important; inset: 0; z-index: 9;
    border: 0 !important; border-radius: 0 !important }
  .example-stage .split { display: block !important }
  .example-stage .surface { width: 100vw; height: 100vh !important }`

// Window widths. A smaller window shows larger nodes and names.
const widths = {
  'chord-diagram--who-moves-where': 560,
  'orthogonal-layout--shop-tables': 760,
  'react-building-blocks--analysis': 860,
  'react-building-blocks--changes': 900,
  'react-building-blocks--event-timeline': 900,
  'react-building-blocks--find-pattern': 860,
  'react-building-blocks--notes': 860,
  'react-building-blocks--group-picker': 900,
  'react-building-blocks--open-neighbors': 760,
  'react-building-blocks--table': 960,
  'sankey-diagram--follow-the-money': 860,
  'treemap-layout--phone-storage': 900
}

// What people do first in a story, before its graph fills the window.
const steps = {
  'react-building-blocks--analysis': async () => {},
  'react-building-blocks--changes': async () => {},
  'react-building-blocks--find-pattern': (page) =>
    page.getByRole('button', { name: 'Find more like this' }).first().click(),
  'react-building-blocks--notes': async () => {},
  'react-building-blocks--group-picker': (page) =>
    page
      .locator('select', { hasText: 'Team' })
      .first()
      .selectOption({ label: 'Team' }),
  'react-building-blocks--open-neighbors': (page) =>
    page.getByRole('button', { name: 'What did Ben write?' }).click()
}

// Stories that show something else next to the graph.
const besideGraph = [
  'react-building-blocks--event-timeline',
  'react-building-blocks--table'
]

const browser = await chromium.launch({
  executablePath: process.env.GRAPHORA_CHROMIUM || undefined
})
let failed = 0
for (const story of ids.length ? ids : stories)
  for (const mode of ['light', 'dark']) {
    const width = widths[story] ?? 640
    const context = await browser.newContext({
      viewport: { width, height: Math.round((width * HEIGHT) / WIDTH) },
      deviceScaleFactor: WIDTH / width,
      colorScheme: mode,
      reducedMotion: 'reduce'
    })
    try {
      const page = await context.newPage()
      await page.addInitScript((content) => {
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style')
          style.textContent = content
          document.head.append(style)
        })
      }, css)
      await page.goto(
        `${base}/storybook/iframe.html?id=${story}&viewMode=story`
      )
      await page.locator('canvas').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(2500)
      if (steps[story]) {
        await steps[story](page)
        await page.waitForTimeout(1500)
        await page
          .locator('canvas')
          .first()
          .evaluate((canvas) => {
            let graph = canvas.parentElement
            while (
              !graph.style.height.endsWith('00px') &&
              !/[24]0px$/.test(graph.style.height)
            )
              graph = graph.parentElement
            graph.style.cssText +=
              ';position:fixed;inset:0;z-index:2147483647;height:100vh;background:Canvas'
          })
        await page.waitForTimeout(500)
        await page
          .getByRole('button', { name: 'Show whole graph' })
          .first()
          .click()
        await page.mouse.move(0, 0)
        await page.waitForTimeout(1000)
      }
      // These stories have text around their view: scroll its first view into the
      // middle and hide the rest.
      if (besideGraph.includes(story))
        await page
          .locator('canvas')
          .first()
          .evaluate((canvas) => {
            for (const text of document.querySelectorAll('h1, h2, p'))
              text.style.visibility = 'hidden'
            const second = document.querySelector('h2')
            for (let next = second; next; next = next.nextElementSibling)
              next.style.visibility = 'hidden'
            document.body.style.paddingBlock = '100vh'
            canvas.scrollIntoView({ block: 'center' })
          })
      await page.waitForTimeout(500)
      const png = await page.screenshot({ animations: 'disabled' })
      const webp = await page.evaluate(
        async ({ png, WIDTH, HEIGHT }) => {
          const image = document.createElement('img')
          image.src = 'data:image/png;base64,' + png
          await image.decode()
          const canvas = document.createElement('canvas')
          canvas.width = WIDTH
          canvas.height = HEIGHT
          canvas.getContext('2d').drawImage(image, 0, 0, WIDTH, HEIGHT)
          return canvas.toDataURL('image/webp', 0.86).split(',')[1]
        },
        { png: png.toString('base64'), WIDTH, HEIGHT }
      )
      await writeFile(
        new URL(`pictures/${story}-${mode}.webp`, root),
        webp,
        'base64'
      )
      console.log(`${story} ${mode}`)
    } catch (error) {
      failed += 1
      console.error(`${story} ${mode}: ${error.message}`)
    }
    await context.close()
  }
await browser.close()
if (failed) process.exitCode = 1
