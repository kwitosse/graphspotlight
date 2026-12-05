import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const root = new URL('../', import.meta.url)
const readme = readFileSync(new URL('README.md', root), 'utf8')

test.each([
  {
    path: 'docs/assets/readme-waterpipe.png',
    caption: '55% utilization'
  },
  {
    path: '.github/media/commerce-map.png',
    caption: 'Checkout and its direct connections'
  }
])(
  'README links a compact graph capture with descriptive alt text ($path)',
  ({ path, caption }) => {
    const image = Array.from(readme.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)).find(
      ([, , source]) => source === path
    )
    expect(image?.[1]).toContain(caption)

    const png = readFileSync(new URL(path, root))
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    const width = png.readUInt32BE(16)
    expect(width).toBeGreaterThanOrEqual(640)
    expect(width).toBeLessThanOrEqual(780)
    expect(png.readUInt32BE(20)).toBeLessThan(width)
    expect(png.length).toBeLessThan(100_000)
  }
)
