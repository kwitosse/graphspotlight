import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import process from 'node:process'
import { test, expect } from '@playwright/test'

const openFreeMapStyle = 'https://tiles.openfreemap.org/styles/positron'

test.beforeEach(async ({ page }) => {
  await page.route(openFreeMapStyle, (route) =>
    route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        version: 8,
        sources: {
          places: {
            type: 'geojson',
            attribution: 'OpenFreeMap · © OpenStreetMap contributors',
            data: {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [13.405, 52.52] }
            }
          }
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#edf1ea' }
          },
          { id: 'places', type: 'circle', source: 'places' }
        ]
      }
    })
  )
})

for (const framework of ['vanilla', 'react']) {
  test(`${framework}: visitor source, map/topology, checkpoint and own data`, async ({
    page
  }) => {
    const errors: string[] = [],
      external: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('request', (request) => {
      if (
        !request.url().startsWith('http://127.0.0.1:4189') &&
        !request.url().startsWith('blob:') &&
        !request.url().startsWith('data:')
      )
        external.push(request.url())
    })
    await page.goto(`/${framework}/`)
    await expect(page.locator('#status')).toContainText('Map ready')
    await expect(page.locator('#basemap-status')).toBeEmpty()
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText(
      'OpenFreeMap'
    )
    await expect(page.locator('#back-availability')).toHaveText(
      'Back unavailable: record a view first.'
    )
    await expect(page.locator('#forward-availability')).toHaveText(
      'Forward unavailable: record a view first.'
    )
    await expect(page.locator('#restore-availability')).toHaveText(
      'Restore bookmark unavailable: bookmark a view first.'
    )
    await expect(page.locator('#restore')).toHaveAttribute(
      'aria-describedby',
      'restore-availability'
    )
    await page.locator('#search').fill('Berlin gateway')
    await page.locator('#results button').first().click()
    await expect(page.locator('#detail-content')).toContainText('original ID 0')
    await expect(page.locator('#detail-content')).toContainText(
      'Unlocated queue'
    )
    await page.locator('#focus').click()
    // Focus centers Berlin; selecting a different result must not move it.
    await page.locator('#search').fill('London worker')
    await page.locator('#results button').first().click()
    const canvas = page.locator('.maplibregl-canvas')
    const rectangle = await canvas.boundingBox()
    if (!rectangle) throw Error('Missing painted native canvas')
    await canvas.click({
      position: { x: rectangle.width / 2, y: rectangle.height / 2 }
    })
    await expect(page.locator('#selection')).toContainText('[0]')
    await page.locator('#record').click()
    await expect(page.locator('#saved-status')).toContainText(
      '1 recorded checkpoints'
    )
    await expect(page.locator('#back-availability')).toContainText(
      'first recorded checkpoint'
    )
    await expect(page.locator('#forward-availability')).toContainText(
      'latest recorded checkpoint'
    )
    await page.locator('#bookmark').click()
    await expect(page.locator('#restore-availability')).toBeEmpty()
    await page.locator('#mode').click()
    await expect(page.locator('#scene-title')).toHaveText(
      'Same source topology'
    )
    await expect(page.locator('#selection')).toContainText('[0]')
    await expect(page.locator('#fit')).toBeDisabled()
    await expect(page.locator('#reset')).toBeDisabled()
    await expect(page.locator('#focus')).toBeDisabled()
    await expect(page.locator('#camera-availability')).toContainText(
      'require map mode'
    )
    await expect(page.locator('#focus-availability')).toContainText(
      'requires map mode'
    )
    await expect(page.locator('#record')).toBeEnabled()
    await expect(page.locator('#bookmark')).toBeEnabled()
    await page.locator('#record').click()
    await expect(page.locator('#saved-status')).toContainText(
      '2 recorded checkpoints'
    )
    await expect(page.locator('#back-availability')).toBeEmpty()
    await expect(page.locator('#forward-availability')).toContainText(
      'latest recorded checkpoint'
    )
    await page.locator('#back').click()
    await expect(page.locator('#back-availability')).toContainText(
      'first recorded checkpoint'
    )
    await expect(page.locator('#forward-availability')).toBeEmpty()
    await expect(page.locator('#scene-title')).toHaveText('Service locations')
    await page.locator('#forward').click()
    await expect(page.locator('#scene-title')).toHaveText(
      'Same source topology'
    )
    await page.locator('#restore').click()
    await expect(page.locator('#scene-title')).toHaveText('Service locations')
    await page.locator('#fit').click()
    await page.locator('#reset').click()
    await page.locator('#search').fill('Forwards catalog')
    await page.locator('#results button').first().click()
    await expect(page.locator('#detail-content')).toContainText('berlin-paris')
    await expect(page.locator('#detail-content')).toContainText(
      'Paris API [""]'
    )
    for (const [query, status] of [
      ['Unlocated queue', 'missing'],
      ['Invalid registry', 'invalid'],
      ['Polar archive', 'unsupported-projection']
    ]) {
      await page.locator('#search').fill(query)
      await page.locator('#results button').first().click()
      await expect(page.locator('#location-status')).toContainText(status)
      await expect(page.locator('#focus')).toBeDisabled()
    }
    await page.locator('#close').click()
    await expect(page.locator('#results button').first()).toBeFocused()
    await page.getByText('Use your own data', { exact: true }).click()
    await page.locator('#load').click()
    await expect(page.locator('#admission')).toContainText('Published 3')
    await expect(page.locator('#restore')).toBeDisabled()
    await expect(page.locator('#back')).toBeDisabled()
    await expect(page.locator('#forward')).toBeDisabled()
    await expect(page.locator('#back-availability')).toContainText(
      'record a view first'
    )
    await expect(page.locator('#restore-availability')).toContainText(
      'bookmark a view first'
    )
    await page.locator('#search').fill('Own Berlin')
    await page.locator('#results button').first().click()
    await expect(page.locator('#focus')).toBeEnabled()
    await page.locator('#bookmark').click()
    await expect(page.locator('#restore')).toBeEnabled()
    await page
      .locator('#nodes')
      .fill(
        '{"nodes":[{"id":"bad"}],"edges":[{"source":"bad","target":"missing"}]}'
      )
    await page.locator('#load').click()
    await expect(page.locator('#admission')).toContainText(
      'Rejected; current view retained'
    )
    await expect(page.locator('#detail-content')).toContainText('Own Berlin')
    await expect(page.locator('#selection')).toContainText('[0]')
    await expect(page.locator('#restore')).toBeEnabled()
    await page.locator('#preset').selectOption('csv')
    await page.locator('#load').click()
    await expect(page.locator('#admission')).toContainText('Published 5')
    await page.locator('#search').fill('Own Berlin')
    await page.locator('#results button').first().click()
    await expect(page.locator('#detail-content')).toContainText('"001"')
    await expect(page.locator('#focus')).toBeEnabled()
    await page.locator('#preset').selectOption('json')
    await page.locator('#nodes').fill(
      JSON.stringify({
        nodes: [
          {
            id: 'west',
            label: 'West service',
            data: { location: { longitude: -170, latitude: 40 } }
          },
          {
            id: 'east',
            label: 'East service',
            data: { location: { longitude: 170, latitude: 40 } }
          }
        ],
        edges: []
      })
    )
    await page.locator('#load').click()
    await expect(page.locator('#admission')).toContainText('Published 2')
    await page.locator('#fit').click()
    await expect(page.locator('#status')).toContainText('Fit unavailable')
    await page.locator('#catalog').click()
    await page.locator('#search').fill('')
    await page.getByText('Use your own data', { exact: true }).click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: `test-results/${framework}-desktop.png` })
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 850 })
      await page.waitForTimeout(250)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      await expect(page.locator('#attribution')).toBeVisible()
      await page.locator('#search').fill('Berlin')
      await page.locator('#results button').first().click()
      await page.locator('#focus').click()
      await page.locator('#close').click()
      await page.locator('#scene').scrollIntoViewIfNeeded()
      await page.screenshot({ path: `test-results/${framework}-${width}.png` })
    }
    expect(errors).toEqual([])
    expect(new Set(external)).toEqual(new Set([openFreeMapStyle]))
  })
  test(`${framework}: copying visitor recipe files keeps a manual fallback`, async ({
    page
  }) => {
    const mainFile = framework === 'react' ? 'main.tsx' : 'main.ts'
    const recipe = Object.fromEntries(
      await Promise.all(
        [
          ['package.json', 'package.json'],
          ['vite.config.ts', 'vite.config.ts'],
          ['index.html', `${framework}/index.html`],
          [mainFile, `${framework}/${mainFile}`],
          ['map-source-readiness.ts', 'map-source-readiness.ts'],
          ['public/THIRD_PARTY_NOTICES.txt', 'THIRD_PARTY_NOTICES.txt'],
          ['public/GRAPHORA-LICENSE.txt', 'GRAPHORA-LICENSE.txt']
        ].map(async ([name, source]) => [
          name,
          await readFile(
            new URL(`../recipes/${source}`, import.meta.url),
            'utf8'
          )
        ])
      )
    )
    const errors: string[] = []
    const writes: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.exposeFunction('recordRecipeCopy', (text: string) => {
      writes.push(text)
    })
    await page.goto(`/${framework}/`)
    await page.getByText('Copy the code', { exact: true }).click()
    const selector = page.getByLabel('Files')
    const source = page.locator('#recipe-source')
    const status = page.locator('#recipe-status')
    const copyFile = page.getByRole('button', { name: 'Copy selected file' })
    const copyBundle = page.getByRole('button', {
      name: 'Copy complete file bundle (JSON)'
    })
    await selector.selectOption('vite.config.ts')
    expect(await source.textContent()).toBe(recipe['vite.config.ts'])
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: Reflect.get(window, 'recordRecipeCopy') }
      })
    })
    await copyFile.click()
    await expect(status).toContainText('Copied selected consumer file.')
    await copyBundle.click()
    await expect(status).toContainText('Copied complete file bundle.')
    expect(writes[0]).toBe(recipe['vite.config.ts'])
    expect(JSON.parse(writes[1])).toEqual(recipe)

    for (const clipboard of ['denied', 'absent']) {
      await page.evaluate((state) => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value:
            state === 'absent'
              ? undefined
              : { writeText: () => Promise.reject(new Error('Copy denied.')) }
        })
      }, clipboard)
      await copyFile.click()
      await expect(status).toHaveText(
        'Select and copy the source below; clipboard access is unavailable.'
      )
      await copyBundle.click()
      await expect(status).toHaveText(
        'Clipboard unavailable. Copy each file from the source selector.'
      )
      expect(await source.textContent()).toBe(recipe['vite.config.ts'])
    }
    expect(writes).toHaveLength(2)
    expect(errors).toEqual([])
  })
}

test('an unavailable OpenFreeMap style falls back to the local grid', async ({
  page
}) => {
  await page.route(openFreeMapStyle, (route) => route.abort())
  await page.goto('/vanilla/')
  await expect(page.locator('#basemap-status')).toContainText(
    'Showing the local reference grid'
  )
  await expect(page.locator('#status')).toContainText('Map ready')
  await expect(page.locator('#fit')).toBeEnabled()
  await page.locator('#mode').click()
  await expect(page.locator('#scene-title')).toHaveText('Same source topology')
  await page.locator('#mode').click()
  await expect(page.locator('#scene-title')).toHaveText('Service locations')
})

test('displayed recipe build relocates under a separate-origin subpath', async ({
  page
}) => {
  // A second origin serves the same production consumer artifact with user-owned
  // static input files. The compiled sources are the exact ?raw copy targets.
  for (const framework of ['vanilla', 'react']) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`http://127.0.0.1:4190/consumer/recipes/${framework}/`)
    await expect(page.locator('#status')).toContainText(
      'ready: 2 usable source locations'
    )
    await expect(page.locator('canvas')).toHaveCount(2)
    await page.screenshot({ path: `test-results/copied-${framework}.png` })
    const canvas = page.locator('canvas[data-graphora-renderer="canvas-2d"]')
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await expect
        .poll(() =>
          canvas.evaluate((element: HTMLCanvasElement) => {
            const { width: w, height: h } = element
            if (
              Math.abs(w - element.closest<HTMLElement>('#map')!.clientWidth) >
              2
            )
              return false
            const pixels = element
              .getContext('2d')!
              .getImageData(0, 0, w, h).data
            let west = 0
            let east = 0
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4
                if (
                  pixels[i] !== 37 ||
                  pixels[i + 1] !== 99 ||
                  pixels[i + 2] !== 235
                )
                  continue
                if (x < 8 || x >= w - 8 || y < 8 || y >= h - 8) return false
                if (x < w / 2) west++
                else east++
              }
            }
            return west > 100 && east > 100
          })
        )
        .toBe(true)
    }
  }
})

for (const framework of ['vanilla', 'react']) {
  test(`${framework}: map constructor failure retains source and topology alternatives`, async ({
    page
  }) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        kind: string,
        ...options: unknown[]
      ) {
        if (
          kind === 'webgl' ||
          kind === 'webgl2' ||
          kind === 'experimental-webgl'
        )
          return null
        return Reflect.apply(getContext, this, [kind, ...options])
      } as typeof getContext
    })
    await page.goto(`/${framework}/`)
    await expect(page.locator('#status')).toContainText('Map unavailable')
    await expect(page.locator('#basemap-status')).toHaveText(
      'The map renderer could not load. Showing the source topology.'
    )
    await expect(page.locator('#mode-availability')).toContainText(
      'map could not start'
    )
    await expect(page.locator('#mode')).toBeDisabled()
    await expect(page.locator('#fit')).toHaveAccessibleDescription(
      /map could not start/
    )
    await expect(page.locator('#record')).toBeEnabled()
    await expect(page.locator('#bookmark')).toBeEnabled()
    await expect(page.locator('#capture-availability')).toBeEmpty()
    await expect(page.locator('#scene-title')).toHaveText(
      'Same source topology'
    )
    await page.locator('#search').fill('Berlin gateway')
    await page.locator('#results button').first().click()
    await expect(page.locator('#detail-content')).toContainText(
      'Unlocated queue'
    )
    await expect(page.locator('#focus')).toBeDisabled()
    await expect(page.locator('#reset')).toHaveAccessibleDescription(
      /map could not start/
    )
    await expect(page.locator('#focus')).toHaveAccessibleDescription(
      /map could not start/
    )
  })
}

test('Vanilla visitor releases owned DOM and listeners on page retirement', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  for (let generation = 0; generation < 2; generation++) {
    await page.goto('/vanilla/')
    await expect(page.locator('#status')).toContainText('Map ready')
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    await expect(page.locator('#app')).toBeEmpty()
    await expect(page.locator('canvas')).toHaveCount(0)
    await page.keyboard.press('ArrowRight')
  }
  expect(errors).toEqual([])
})

test('pending native worker/style permits topology escape and gates map return', async ({
  page
}) => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/maplibre-gl-worker-*.js', async (route) => {
    await gate
    await route.continue()
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('#record')).toBeDisabled()
  await expect(page.locator('#bookmark')).toBeDisabled()
  await expect(page.locator('#capture-availability')).toContainText(
    'map style loads'
  )
  await expect(page.locator('#camera-availability')).toContainText(
    'map style loads'
  )
  await page.locator('#mode').click()
  await expect(page.locator('#scene-title')).toHaveText('Same source topology')
  await expect(page.locator('#mode')).toBeDisabled()
  await expect(page.locator('#mode-availability')).toContainText(
    'map style loads'
  )
  await expect(page.locator('#record')).toBeEnabled()
  await expect(page.locator('#bookmark')).toBeEnabled()
  await expect(page.locator('#capture-availability')).toBeEmpty()
  await expect(page.locator('#reset')).toBeDisabled()
  await page.locator('#search').fill('Berlin gateway')
  await page.locator('#results button').first().click()
  await expect(page.locator('#detail-content')).toContainText('original ID 0')
  release()
  await expect(page.locator('#mode')).toBeEnabled()
  await expect(page.locator('#mode-availability')).toBeEmpty()
  await page.locator('#mode').click()
  await expect(page.locator('#status')).toContainText('Map ready')
  await expect(page.locator('#selection')).toContainText('[0]')
  expect(errors).toEqual([])
})

test('both visitor entries download the complete committed example workspace', async ({
  page,
  request
}) => {
  const archive = new URL(
    '../../../dist/examples/geo-maplibre/source.tar',
    import.meta.url
  )
  const expected = await readFile(archive)
  const verification = JSON.parse(
    execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL('../scripts/verify-source-archive.mjs', import.meta.url)
        )
      ],
      { encoding: 'utf8', maxBuffer: 1024 * 1024 }
    )
  ) as { files: Record<string, unknown> }
  expect(
    Object.hasOwn(verification.files, 'examples/geo-maplibre/shared/app.ts')
  ).toBe(true)
  expect(Object.hasOwn(verification.files, 'LICENSE')).toBe(true)
  for (const framework of ['vanilla', 'react']) {
    await page.goto(`/${framework}/`)
    const link = page.getByRole('link', {
      name: 'Download complete example workspace'
    })
    await expect(link).toHaveAttribute('href', '../source.tar')
    const response = await request.get(
      new URL('../source.tar', page.url()).href
    )
    expect(response.ok()).toBe(true)
    expect((await response.body()).equals(expected)).toBe(true)
  }
})
