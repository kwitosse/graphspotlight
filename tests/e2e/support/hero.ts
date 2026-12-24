import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'

const data = JSON.parse(
  readFileSync(
    new URL(
      '../../../examples/gallery/src/hero-packages.json',
      import.meta.url
    ),
    'utf8'
  )
) as {
  packages: [string, string, number, number, number][]
  edges: [number, number][]
}

export const packageNames = data.packages.map(([name]) => name)

/** Steps from jest to every package, counted along the edges. */
const steps = new Map([[0, 0]])
for (const [at, step] of steps)
  for (const [source, target] of data.edges)
    if (source === at && !steps.has(target)) steps.set(target, step + 1)

/** What the hero must say about a package, read from its dataset. */
export function expectedPackage(name: string) {
  const index = packageNames.indexOf(name)
  if (index < 0) throw new Error(`The hero data has no package ${name}`)
  const way: number[] = []
  for (let at = index; at >= 0; at = data.packages[at][4]) way.unshift(at)
  // The stored way must be real and as short as possible.
  expect(way[0]).toBe(0)
  expect(way).toHaveLength(steps.get(index)! + 1)
  for (const [at, target] of way.slice(1).entries())
    expect(data.edges).toContainEqual([way[at], target])
  const neededBy = data.edges.filter(([, target]) => target === index).length
  const needs = data.edges.filter(([source]) => source === index).length
  return {
    name,
    way: way.map((at) => packageNames[at]),
    facts:
      `${neededBy} ${neededBy === 1 ? 'package needs' : 'packages need'} it. ` +
      (needs ? `It needs ${needs} itself.` : 'It needs none itself.'),
    show: `${name}@${data.packages[index][1]}`
  }
}

export async function openHome(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
}

export async function expectPackage(page: Page, name: string): Promise<void> {
  const expected = expectedPackage(name)
  await expect(page.locator('#hero-name')).toHaveText(name)
  await expect(page.locator('#hero-way')).toHaveText(expected.way.join(' → '))
  await expect(page.locator('#hero-facts')).toHaveText(expected.facts)
}

/**
 * The middle of the selected package on the canvas, in CSS pixels. The selected
 * node is the only patch of the accent color that is wider than a line or letter.
 */
export async function selectedPoint(
  page: Page
): Promise<{ x: number; y: number }> {
  const read = () =>
    page.locator('#hero-graph canvas').evaluate((canvas: HTMLCanvasElement) => {
      const { width, height } = canvas
      const { data: pixels } = canvas
        .getContext('2d')!
        .getImageData(0, 0, width, height)
      const accent = getComputedStyle(document.documentElement)
        .getPropertyValue('--product-accent')
        .trim()
      const color = [1, 3, 5].map((at) =>
        parseInt(accent.slice(at, at + 2), 16)
      )
      const marked = (x: number, y: number) => {
        const i = (y * width + x) * 4
        return color.every((value, channel) => pixels[i + channel] === value)
      }
      const found: [number, number][] = []
      for (let y = 3; y < height - 3; y++)
        for (let x = 3; x < width - 3; x++)
          if (
            [-3, 0, 3].every((dy) =>
              [-3, 0, 3].every((dx) => marked(x + dx, y + dy))
            )
          )
            found.push([x, y])
      if (found.length === 0) return null
      const middle = (axis: 0 | 1) =>
        found.reduce((sum, point) => sum + point[axis], 0) / found.length
      return {
        x: (middle(0) * canvas.clientWidth) / width,
        y: (middle(1) * canvas.clientHeight) / height
      }
    })
  // The text changes at once, the canvas with one of the next frames.
  let last = await read()
  await expect
    .poll(async () => {
      await page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done))
          )
      )
      const before = last
      last = await read()
      return last !== null && last.x === before?.x && last.y === before.y
    })
    .toBe(true)
  return last!
}
