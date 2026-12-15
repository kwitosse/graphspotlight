// Capture the live gallery Canvas and its selection details for the README.
// Run after pnpm build with the gallery open on a loopback Vite server.
import { chromium, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/')
if (
  url.protocol !== 'http:' ||
  !['127.0.0.1', 'localhost'].includes(url.hostname)
)
  throw new Error('Use a local gallery URL.')

const browser = await chromium.launch()
try {
  // Readers without <picture> may use a dark background with the light logo.
  const lockup = await readFile(
    new URL('../docs/public/brand/lockup-light.svg', import.meta.url),
    'base64'
  )
  const logo = await browser.newPage({ deviceScaleFactor: 2 })
  await logo.setContent(
    `<img src="data:image/svg+xml;base64,${lockup}" width="431" alt="GraphSpotlight"
          style="display:block;padding:8px 12px;background:white;border-radius:12px">`
  )
  await logo.locator('img').screenshot({
    path: fileURLToPath(
      new URL('../.github/media/lockup-fallback.png', import.meta.url)
    ),
    omitBackground: true
  })
  await logo.close()

  for (const mode of ['light', 'dark']) {
    for (const compact of [false, true]) {
      const width = compact ? 350 : 934
      const height = compact ? 382 : 362
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
        deviceScaleFactor: 2,
        colorScheme: mode,
        reducedMotion: 'reduce'
      })
      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === url.origin
          ? route.continue()
          : route.abort()
      )
      await page.goto(url.href)
      const map = page.locator('#hero-graph')
      await expect(map).toHaveAttribute('data-ready', 'true')
      const picker = page.getByLabel('Inspect a service')
      await picker.selectOption('orders')
      const detail = page.locator('#service-detail')
      await expect(detail).toContainText('Checkout · Inventory')
      await expect(detail).toContainText('Notify')
      await picker.selectOption('checkout')
      await expect(detail.locator('h2')).toHaveText('Checkout')
      await expect(detail).toContainText('Orders · Inventory · Payments')
      await expect(detail).toContainText('API')

      // Art-direct only the browser capture. The graph keeps its own layers,
      // positions, highlights and labels. Both text rows come from the picker.
      await page.evaluate(
        ({ width, height, compact }) => {
          const { document } = globalThis
          const card = document.createElement('section')
          card.id = 'readme-card'
          card.style.width = width + 'px'
          card.style.height = height + 'px'
          const info = document.createElement('div')
          info.className = 'caption'
          const selected =
            document.querySelector('#service-detail h2').textContent
          const rows = Array.from(
            document.querySelectorAll('#service-detail .relation-label'),
            (label) => label.parentElement
          )
          if (compact) {
            const status = document.createElement('span')
            status.textContent =
              rows[0].lastChild.textContent +
              ' → ' +
              selected +
              ' → ' +
              rows[1].lastChild.textContent.split(' · ').length +
              ' services'
            info.append(status)
          } else {
            const tag = document.createElement('span')
            tag.textContent = 'Service map'
            const heading = document.createElement('h2')
            const accent = document.createElement('b')
            accent.textContent = selected + '?'
            heading.append('Who calls ', accent)
            info.append(tag, heading, ...rows.map((row) => row.cloneNode(true)))
          }
          card.append(info, document.querySelector('#hero-graph'))
          document.body.append(card)
        },
        { width, height, compact }
      )
      await page.addStyleTag({
        content: `
        #readme-card { position:fixed; inset:0 auto auto 0; z-index:9999; overflow:hidden;
          display:grid; grid-template-columns:${compact ? '1fr' : '362px 1fr'};
          grid-template-rows:${compact ? '54px 1fr' : '1fr'};
          background:var(--product-subtle); color:var(--product-text); border-radius:18px; text-align:left }
        #readme-card::after { content:''; position:absolute; inset:0; pointer-events:none;
          border:1px solid var(--product-line); border-radius:inherit }
        #readme-card .caption {display:flex;flex-direction:column; justify-content:center;
          align-items:${compact ? 'center' : 'flex-start'}; padding:${compact ? '0' : '0 0 0 36px'}; background:var(--product-page);
          border-${compact ? 'bottom' : 'right'}:1px solid var(--product-line) }
        #readme-card .caption span { color:var(--product-accent); font:700 ${compact ? '15px system-ui' : '13px monospace'};
          letter-spacing:${compact ? '-.02em' : '.105em'};text-transform:${compact ? 'none' : 'uppercase'} }
        #readme-card h2 { font:750 46px/1.04 system-ui; letter-spacing:-.055em; margin:16px 0 5px }
        #readme-card h2 b { display:block;color:var(--product-accent);font-weight:inherit }
        #readme-card p { font:650 17px/1.4 system-ui;letter-spacing:-.02em;margin:17px 0 0 }
        #readme-card strong {display:block; color:var(--product-muted);font:500 14px/1.5 system-ui}
        #readme-card #hero-graph {width:100%;height:100%;min-height:0;border:0}
      `
      })
      await page.evaluate(() => globalThis.document.fonts.ready)
      await expect(map.locator('canvas').first()).toBeVisible()
      await page.locator('#map-fit').evaluate((button) => button.click())
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            globalThis.requestAnimationFrame(() =>
              globalThis.requestAnimationFrame(resolve)
            )
          )
      )
      const suffix = compact ? '-compact' : ''
      await page.screenshot({
        path: fileURLToPath(
          new URL(
            `../.github/media/checkout${suffix}-${mode}.png`,
            import.meta.url
          )
        ),
        clip: { x: 0, y: 0, width, height },
        animations: 'disabled'
      })
      await page.close()
    }
  }
} finally {
  await browser.close()
}
