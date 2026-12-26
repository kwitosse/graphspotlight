// Render the SDK illustrations and the logo fallback, and capture the social
// card from the start page of the local site.
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const socialOnly = process.argv[2] === '--social'
const depotOnly = process.argv[2] === '--depot'
const waterpipeOnly = process.argv[2] === '--waterpipe'
const origin = new URL(
  (waterpipeOnly || depotOnly || socialOnly
    ? process.argv[3]
    : process.argv[2]) ?? 'http://127.0.0.1:4173'
)
if (
  origin.protocol !== 'http:' ||
  !['localhost', '127.0.0.1'].includes(origin.hostname)
)
  throw new Error('Use a local preview URL.')

const browser = await chromium.launch({
  executablePath: process.env.GRAPHORA_CHROMIUM
})
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    reducedMotion: 'reduce'
  })
  await context.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin.origin
      ? route.continue()
      : route.abort()
  )
  const page = await context.newPage()

  const localFile = (path) => fileURLToPath(new URL(path, import.meta.url))
  if (!socialOnly) {
    if (!depotOnly) await captureExample('waterpipe')
    if (!waterpipeOnly) await captureExample('depot')
  }
  if (!waterpipeOnly && !depotOnly) await captureSocialCard()
  if (!waterpipeOnly && !depotOnly && !socialOnly) await captureLogo()

  async function captureExample(name) {
    const depot = name === 'depot'
    const scene = await build({
      entryPoints: [localFile(`./readme-${name}.ts`)],
      tsconfig: localFile('../tsconfig.base.json'),
      bundle: true,
      write: false,
      format: 'iife'
    })
    for (const mode of ['light', 'dark']) {
      for (const compact of [false, true]) {
        const card = await context.newPage()
        await card.emulateMedia({ colorScheme: mode })
        await card.setContent(`
          <!doctype html><html data-graphora-theme="${mode}">
          <style>
            body { margin:0 }
            main { display:flex; position:relative; border-radius:18px; overflow:hidden;
              width:${compact ? 350 : 934}px; flex-direction:${compact && depot ? 'column' : 'row'}; background:var(--product-page) }
            main::after { content:''; position:absolute; inset:0; border-radius:inherit;
              border:1px solid var(--product-line); pointer-events:none }
            header { display:${compact ? 'none' : 'block'}; width:362px; align-self:center;
              padding:0 36px; box-sizing:border-box; color:var(--product-text); font:500 16px/1.45 system-ui }
            span { font:700 13px monospace; letter-spacing:.105em; text-transform:uppercase }
            h2 { font:750 46px/1.04 system-ui; letter-spacing:-.055em; margin:12px 0 16px }
            b, span { color:var(--product-accent) }
            b { display:block; font-weight:inherit }
            section { flex:1 }
            section+section { border-${compact ? 'top' : 'left'}:1px solid var(--product-line) }
            p { display:flex; justify-content:space-between; align-items:center; margin:0;
              height:${compact ? 44 : 56}px; padding:0 ${compact ? 18 : 26}px; border-bottom:1px solid var(--product-line);
              color:var(--product-text); font:600 ${compact ? 13 : 16}px system-ui }
            strong { color:var(--product-accent); white-space:pre }
            .graph { position:relative; height:${compact ? 178 : 246}px }
            #network { flex:1; height:${compact ? 166 : 254}px; border-left:${compact ? 0 : 1}px solid var(--product-line) }
          </style>
          <main>
            ${
              depot
                ? `<section id="before"><p>All links open<strong></strong></p><div class="graph"></div></section>
              <section id="after"><p>S → A closed<strong></strong></p><div class="graph"></div></section>`
                : `
            <header><span>Waterpipe</span>
              <h2>Which link <b>is busier?</b></h2>
              The band widens as the link uses more of its capacity.
            </header>
            <div class="graph" id="network"></div>`
            }
          </main></html>
        `)
        await card.addStyleTag({
          path: localFile('../examples/shared/product.css')
        })
        await card.addScriptTag({ content: scene.outputFiles[0].text })
        await expect(card.locator('.graph[data-ready=true]')).toHaveCount(
          depot ? 2 : 1
        )
        if (depot) {
          await expect(card.locator('#before strong')).toHaveText(
            'S → A → T · 2 min'
          )
          await expect(card.locator('#after strong')).toHaveText(
            'S → B → T · 5 min'
          )
        }
        await expect(card.locator('canvas').first()).toBeVisible()
        const suffix = compact ? '-compact' : ''
        await card.locator('main').screenshot({
          path: localFile(`../.github/media/${name}${suffix}-${mode}.png`),
          omitBackground: true,
          animations: 'disabled'
        })
        await card.close()
      }
    }
  }

  // Readers without <picture> may use a dark background with the light logo.
  async function captureLogo() {
    const lockup = await readFile(
      localFile('../docs/public/brand/lockup-light.svg'),
      'base64'
    )
    const logo = await browser.newPage({ deviceScaleFactor: 2 })
    await logo.setContent(
      `<img src="data:image/svg+xml;base64,${lockup}" width="431" alt="GraphSpotlight"
          style="display:block;padding:8px 12px;background:white;border-radius:12px">`
    )
    await logo.locator('img').screenshot({
      path: localFile('../.github/media/lockup-fallback.png'),
      omitBackground: true
    })
    await logo.close()
  }

  // The live graph, heading and brand of the start page, without its controls.
  async function captureSocialCard() {
    await page.setViewportSize({ width: 1200, height: 630 })
    await page.goto(origin.href)
    const graph = page.locator('#hero-graph')
    await expect(graph).toHaveAttribute('data-ready', 'true')
    await page.locator('#hero-service').selectOption('checkout')
    await expect(page.locator('#hero-name')).toHaveText('Checkout')
    await page.addStyleTag({
      content: `
      .site-nav { position: absolute; top: 56px; z-index: 2; background: none }
      .brand-signature { width: 300px }
      .menu-toggle, .site-links, .start-link, .appearance-controls,
      .hero-lede, .hero-actions, .hero-install, .hero .eyebrow, .stage-head, .stage-card { display: none !important }
      .site-nav { border: 0 }
      .hero { height: 630px; padding: 0; gap: 24px; grid-template-columns: 548px 1fr }
      .hero-copy { padding: 84px 0 0 }
      .hero h1 { font-size: 72px }
      .stage { margin-right: -16px }
      .hero-graph { height: 550px }
    `
    })
    await expect(graph.locator('canvas')).toHaveCSS('height', '550px')
    await page.screenshot({
      path: localFile('./site-social-gallery.png'),
      animations: 'disabled'
    })
  }
} finally {
  await browser.close()
}
