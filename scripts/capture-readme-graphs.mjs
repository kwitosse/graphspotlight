// Render the SDK illustration and capture the commerce demo from the local site.
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const commerceOnly = process.argv[2] === '--commerce'
const waterpipeOnly = process.argv[2] === '--waterpipe'
const origin = new URL(
  (waterpipeOnly || commerceOnly ? process.argv[3] : process.argv[2]) ??
    'http://127.0.0.1:4173'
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
    const scene = await build({
      entryPoints: [localFile('./readme-waterpipe.ts')],
      tsconfig: localFile('../tsconfig.base.json'),
      bundle: true,
      write: false,
      format: 'iife'
    })
    await page.setContent(
      '<style>*{margin:0}#network{position:relative;width:380px;height:218px}</style><div id="network"></div>'
    )
    await page.addScriptTag({ content: scene.outputFiles[0].text })
    const network = page.locator('#network')
    await expect(network).toHaveAttribute('data-ready', 'true')
    // For the smaller checked-in palette PNG, run from the repository root with Pillow:
    // python3 -c "from PIL import Image; p='docs/assets/readme-waterpipe.png'; Image.open(p).quantize(256, dither=Image.Dither.NONE).save(p, optimize=True)"
    await network.screenshot({
      path: localFile('../docs/assets/readme-waterpipe.png'),
      animations: 'disabled'
    })
  }
  if (!waterpipeOnly) await captureCommerce()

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
