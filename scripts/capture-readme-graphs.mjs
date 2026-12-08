// Render the SDK illustration and capture the commerce demo from the local site.
import { chromium, expect } from '@playwright/test'
import { build } from 'esbuild'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const waterpipeOnly = process.argv[2] === '--waterpipe'
const origin = new URL(
  (waterpipeOnly ? undefined : process.argv[2]) ?? 'http://127.0.0.1:4173'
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

  if (!waterpipeOnly) await captureCommerce()

  async function captureCommerce() {
    await page.goto(new URL('/gallery/', origin).href)
    const commerce = page.locator('#hero-graph')
    await expect(commerce).toHaveAttribute('data-ready', 'true')
    await page.getByLabel('Inspect a service').selectOption('checkout')
    const details = page.locator('#service-detail')
    await expect(details.getByRole('heading')).toHaveText('Checkout')
    await expect(details).toContainText('Orders · Inventory · Payments')
    await commerce.scrollIntoViewIfNeeded()
    const map = await commerce.boundingBox()
    if (!map) throw new Error('The commerce map is absent.')
    await capture(commerce, '../.github/media/commerce-map.png', {
      top: Math.ceil(map.y) + 18,
      height: Math.floor(map.height) - 36
    })
  }

  async function capture(surface, relativePath, { top, height }) {
    const box = await surface.boundingBox()
    if (!box || top < box.y || top + height > box.y + box.height)
      throw new Error(`The crop escapes the graph surface: ${relativePath}`)
    const left = Math.ceil(box.x)
    await page.screenshot({
      path: fileURLToPath(new URL(relativePath, import.meta.url)),
      clip: {
        x: left,
        y: top,
        width: Math.floor(box.x + box.width) - left,
        height
      },
      animations: 'disabled'
    })
  }
} finally {
  await browser.close()
}
