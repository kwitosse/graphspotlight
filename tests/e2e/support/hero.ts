import { expect, type Page } from '@playwright/test'
import {
  edges,
  frames,
  services
} from '../../../examples/gallery/src/commerce-map.js'

export const serviceIds = services.map(({ id }) => id)

function service(id: string) {
  const found = services.find((item) => item.id === id)
  if (!found) throw new Error(`The hero has no service ${id}`)
  return found
}

/** What the hero must say about a service, read from its connections. */
export function expectedService(id: string) {
  const { label, about } = service(id)
  const line = (title: string, ids: readonly string[]) =>
    `${title} ${ids.map((item) => service(item).label).join(', ') || 'no other service'}`
  return {
    label,
    about,
    calls: [
      line(
        'Called by',
        edges.filter(({ target }) => target === id).map(({ source }) => source)
      ),
      line(
        'Calls',
        edges.filter(({ source }) => source === id).map(({ target }) => target)
      )
    ]
  }
}

export async function openHome(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
}

export async function chooseService(page: Page, id: string): Promise<void> {
  await page.locator('#hero-service').selectOption(id)
  await expectService(page, id)
}

export async function expectService(page: Page, id: string): Promise<void> {
  const expected = expectedService(id)
  await expect(page.locator('#hero-name')).toHaveText(expected.label)
  await expect(page.locator('#hero-about')).toHaveText(expected.about)
  await expect(page.locator('#hero-calls p')).toHaveText(expected.calls)
  await expect(page.locator('#hero-service')).toHaveValue(id)
}

/** The middle of a service on the canvas, in CSS pixels. */
export async function servicePoint(
  page: Page,
  id: string
): Promise<{ x: number; y: number; radius: number }> {
  const { width, height } = (await page
    .locator('#hero-graph canvas')
    .boundingBox())!
  const layout = width < 480 ? 'tall' : 'wide'
  const zoom = Math.min(
    width / frames[layout].width,
    height / frames[layout].height
  )
  const { [layout]: place, radius } = service(id)
  return {
    x: width / 2 + place[0] * zoom,
    y: height / 2 + place[1] * zoom,
    radius: radius * zoom
  }
}

/** The color of the canvas at a point in CSS pixels. */
export async function colorAt(
  page: Page,
  point: { x: number; y: number }
): Promise<string> {
  return page
    .locator('#hero-graph canvas')
    .evaluate((canvas: HTMLCanvasElement, { x, y }) => {
      const scale = canvas.width / canvas.clientWidth
      const [red, green, blue] = canvas
        .getContext('2d')!
        .getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data
      return `#${[red, green, blue].map((value) => value!.toString(16).padStart(2, '0')).join('')}`
    }, point)
}

/** A spot of the disc above its symbol shows the color of the service. */
export async function fillOf(page: Page, id: string): Promise<string> {
  const { x, y, radius } = await servicePoint(page, id)
  return colorAt(page, { x, y: y - radius * 0.76 })
}

export const colorOf = (id: string) => service(id).fill
