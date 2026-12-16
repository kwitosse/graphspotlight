// Render the SDK illustration and capture the commerce demo from the local site.
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const commerceOnly = process.argv[2] === '--commerce'
const depotOnly = process.argv[2] === '--depot'
const waterpipeOnly = process.argv[2] === '--waterpipe'
const origin = new URL(
  (waterpipeOnly || depotOnly || commerceOnly
    ? process.argv[3]
    : process.argv[2]) ?? 'http://127.0.0.1:4173'
)
if (
  origin.protocol !== 'http:' ||
  !['localhost', '127.0.0.1'].includes(origin.hostname)
)
  throw new Error('Use a local preview URL.')

const browser = await chromium.launch()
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
  if (!commerceOnly) {
    if (!depotOnly) await captureExample('waterpipe')
    if (!waterpipeOnly) await captureExample('depot')
  }
  if (!waterpipeOnly && !depotOnly) await captureCommerce()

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

  async function captureCommerce() {
    await page.goto(new URL('/gallery/', origin).href)
    const commerce = page.locator('#hero-graph')
    await expect(commerce).toHaveAttribute('data-ready', 'true')
    await page.getByLabel('Inspect a service').selectOption('checkout')
    const details = page.locator('#service-detail')
    await expect(details.getByRole('heading')).toHaveText('Checkout')
    await expect(details).toContainText('Orders · Inventory · Payments')
    await commerce.screenshot({
      path: localFile('../.github/media/commerce-map.png'),
      animations: 'disabled'
    })

    // Compose a social card from the same live graph, heading and brand.
    await page.setViewportSize({ width: 1200, height: 630 })
    await page.addStyleTag({
      content: `
      .site-nav, .hero { border: 0; padding: 0 }
      .site-nav { position: absolute; top: 76px }
      .brand-signature { width: 260px }
      .hero { height: 630px }
      .hero-copy { padding-top: 40px }
      .hero h1 { font-size: 76px }
      .hero-visual { align-self: center }
      .hero-graph { height: 440px }
      .nav-links, .appearance-controls, .preview-note, .hero-actions, .hero-items,
      .hero-lede, .service-inspector, .visual-header { display: none }
      .hero-copy::after { content: 'Interactive graphs for TypeScript and React'; font-size: 21px; color: var(--color-muted) }
    `
    })
    await page.evaluate(() =>
      globalThis.scrollTo({ top: 0, behavior: 'instant' })
    )
    await expect(commerce.locator('canvas')).toHaveCSS('height', '440px')
    await page.screenshot({
      path: localFile('./site-social-gallery.png'),
      animations: 'disabled'
    })
  }
} finally {
  await browser.close()
}
