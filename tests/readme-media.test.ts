import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const root = new URL('../', import.meta.url)
const readme = readFileSync(new URL('README.md', root), 'utf8')

function dimensions(path: string, maxBytes: number) {
  const png = readFileSync(new URL(path, root))
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect(png.length).toBeLessThan(maxBytes)
  return [png.readUInt32BE(16), png.readUInt32BE(20)]
}

test('README keeps the original Canvas capture and description', () => {
  const path = '.github/media/commerce-map.png'
  expect(readme).toContain('![Checkout and its direct connections')
  expect(readme).toContain('](' + path + ')')
  const [width, height] = dimensions(path, 100_000)
  expect(width).toBeGreaterThanOrEqual(640)
  expect(width).toBeLessThanOrEqual(780)
  expect(height).toBeLessThan(width)
})

test('README opens with the service map app in both appearances', () => {
  const [picture] =
    /<a href="https:\/\/graphspotlight\.dev\/react\/service-map\/">[\s\S]*?<\/a>/.exec(
      readme
    ) ?? []
  expect(picture).toContain('storefront through checkout and payment')
  for (const mode of ['light', 'dark']) {
    const path = `examples/gallery/showcase/react-service-map-${mode}.webp`
    expect(picture).toContain(`="${path}"`)
    expect(readFileSync(new URL(path, root)).length).toBeLessThan(110_000)
  }
})

test.each([
  {
    name: 'waterpipe',
    demo: 'vanilla/waterpipe/',
    alt: ['Core to Access', 'Primary uses 20%', 'Secondary uses 85%'],
    compactHeight: 332,
    wideHeight: 508
  },
  {
    name: 'depot',
    demo: 'vanilla/what-if/',
    alt: ['S → A → T (2 minutes)', 'S → B → T (5 minutes)'],
    compactHeight: 894,
    wideHeight: 606
  }
])(
  'README links $name to its demo with an accessible compact fallback',
  ({ name, demo, alt, compactHeight, wideHeight }) => {
    const href = 'https://graphspotlight.dev/' + demo
    const picture = Array.from(
      readme.matchAll(
        /<a href="([^"]+)">\s*<picture>([\s\S]*?)<\/picture>\s*<\/a>/g
      )
    ).find(([, url]) => url === href)?.[2]
    const base = '.github/media/' + name
    expect(picture).toContain('<img src="' + base + '-compact-light.png"')
    const description = picture?.match(/alt="([^"]+)"/)?.[1]
    for (const phrase of alt) expect(description).toContain(phrase)
    const sources = Array.from(
      (picture ?? '').matchAll(/<source media="([^"]+)" srcset="([^"]+)"/g),
      ([, query, path]) => [query, path]
    )
    expect(sources).toEqual([
      [
        '(min-width: 641px) and (prefers-color-scheme: dark)',
        base + '-dark.png'
      ],
      ['(min-width: 641px)', base + '-light.png'],
      ['(prefers-color-scheme: dark)', base + '-compact-dark.png']
    ])
    for (const mode of ['light', 'dark']) {
      expect(dimensions(base + '-compact-' + mode + '.png', 100_000)).toEqual([
        700,
        compactHeight
      ])
      expect(dimensions(base + '-' + mode + '.png', 110_000)).toEqual([
        1868,
        wideHeight
      ])
    }
  }
)
