import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import * as canvas from '@napi-rs/canvas'
import {
  renderGraphToImage,
  renderGraphToSvg,
  type GraphServerCanvas,
  type GraphServerFont,
  type GraphSvgPictureOptions
} from '@graphspotlight/engine/server'
import { describe, expect, it, vi } from 'vitest'

import { createMail, drawJobs } from '../examples/server/mail.mjs'
import { trueType, woff } from './fixtures/pdf-fonts.js'

const fontFile = (name: string) =>
  readFileSync(
    path.join(
      path.dirname(
        createRequire(import.meta.url).resolve('pdfjs-dist/package.json')
      ),
      `standard_fonts/LiberationSans-${name}.ttf`
    )
  )
const regular: GraphServerFont = { data: fontFile('Regular'), family: 'Body' }
const bold: GraphServerFont = { data: fontFile('Bold'), family: 'Body' }

const STYLE = 'graphora:style'
const node = (
  id: string,
  x: number,
  style?: Record<string, string | number | boolean>,
  label = id
) => ({
  id,
  label,
  position: { x, y: 0 },
  ...(style && { attributes: { [STYLE]: style } })
})
const pair = {
  nodes: [node('a', -100), node('b', 100)],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const placeOf = (svg: string, text: string) =>
  Number(new RegExp(`<tspan x="([\\d.-]+)"[^>]*>${text}</tspan>`).exec(svg)![1])
const redImage = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#ff0000"/></svg>')}`

async function pixel(data: Uint8Array, x: number, y: number) {
  const image = await canvas.loadImage(data)
  const context = canvas
    .createCanvas(image.width, image.height)
    .getContext('2d')
  context.drawImage(image, 0, 0)
  return [...context.getImageData(x, y, 1, 1).data]
}

describe('SVG on a server', () => {
  it('needs no page and no canvas', async () => {
    expect(globalThis).not.toHaveProperty('document')
    const picture = await renderGraphToSvg({ graph: pair })
    expect(picture).toMatchObject({
      width: 800,
      height: 600,
      type: 'image/svg+xml',
      omittedLayerIds: [],
      missingImages: [],
      missingCharacters: ''
    })
    expect(picture.svg).toContain('>a</tspan>')
    // The whole graph is in view, in its middle.
    expect(placeOf(picture.svg, 'a') + placeOf(picture.svg, 'b')).toBeCloseTo(
      800
    )
  })

  it('makes nodes as wide as the font needs', async () => {
    const width = async (options: Partial<GraphSvgPictureOptions>) => {
      const { width } = await renderGraphToSvg({
        graph: {
          nodes: [node('n', 0, { fitLabel: true, strokeWidth: 0 }, 'mmmmmmmm')]
        },
        viewport: { center: { x: 0, y: 0 }, zoom: 1 },
        trim: true,
        padding: 0,
        ...options
      })
      return width
    }
    const plain = await width({ fonts: [regular] })
    expect(
      await width({
        fonts: [regular, bold],
        theme: { label: { fontFamily: 'Body', fontWeight: '700' } }
      })
    ).toBeGreaterThan(plain)
  })

  it('measures like a canvas with the same font', async () => {
    const labels = ['Payments', 'invoice_line_items', 'Größe', 'Web shop']
    const graph = {
      nodes: labels.map((label, index) =>
        node(String(index), index * 300, { fitLabel: true }, label)
      )
    }
    const options = { graph, fonts: [regular], trim: true, width: 1600 }
    const measured = await renderGraphToSvg(options)
    const drawn = await renderGraphToSvg({ ...options, canvas })
    expect(Math.abs(measured.width - drawn.width)).toBeLessThan(2)
    for (const label of labels)
      expect(
        Math.abs(placeOf(measured.svg, label) - placeOf(drawn.svg, label))
      ).toBeLessThan(2)
  })

  it('names its font and keeps the one of the theme', async () => {
    const own = await renderGraphToSvg({ graph: pair, fonts: [regular] })
    expect(own.fontFamilies).toEqual(['"Body", sans-serif'])
    const themed = await renderGraphToSvg({
      graph: pair,
      fonts: [regular],
      theme: { label: { fontFamily: 'Other' } }
    })
    expect(themed.fontFamilies).toEqual(['Other'])
  })

  it('reports characters that no font has', async () => {
    const graph = { nodes: [node('n', 0, undefined, 'AB カ é')] }
    for (const data of [trueType, woff])
      expect(
        (await renderGraphToSvg({ graph, fonts: [{ data }] })).missingCharacters
      ).toBe('é')
    await expect(
      renderGraphToSvg({ graph, fonts: [{ data: new Uint8Array(40) }] })
    ).rejects.toThrow('not a TTF, OTF or WOFF file')
  })

  it('reports drawings that need a canvas', async () => {
    const options: GraphSvgPictureOptions = {
      graph: pair,
      visuals: {
        node: () => ({
          bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
          hitTest: () => true,
          draw: (context) => context.fillRect(-10, -10, 20, 20)
        })
      }
    }
    const plain = await renderGraphToSvg(options)
    expect(plain.omittedVisuals.map(({ ownerId }) => ownerId)).toEqual([
      'a',
      'b'
    ])
    const full = await renderGraphToSvg({ ...options, canvas })
    expect(full.omittedVisuals).toEqual([])
    expect(full.containsRasterImages).toBe(true)
    await expect(
      renderGraphToSvg({ ...options, unsupportedVisuals: 'raster' })
    ).rejects.toThrow('needs the canvas option')
  })
})

describe('Images on a server', () => {
  it('draws a PNG and other formats', async () => {
    const png = await renderGraphToImage({
      graph: { nodes: [node('a', 0, { fill: '#00ff00', radius: 30 })] },
      canvas,
      viewport: { center: { x: 0, y: 0 }, zoom: 1 },
      width: 200,
      height: 100
    })
    expect([...png.data.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47])
    expect(png).toMatchObject({
      type: 'image/png',
      width: 400,
      height: 200,
      displayWidth: 200,
      displayHeight: 100
    })
    expect(await pixel(png.data, 200, 100)).toEqual([0, 255, 0, 255])
    expect(await pixel(png.data, 5, 5)).toEqual([255, 255, 255, 255])
    const jpeg = await renderGraphToImage({
      graph: pair,
      canvas,
      type: 'image/jpeg',
      pixelRatio: 1
    })
    expect([jpeg.type, jpeg.width]).toEqual(['image/jpeg', 800])
    expect([...jpeg.data.subarray(0, 2)]).toEqual([0xff, 0xd8])
  })

  it('draws images from the data and icons, but loads nothing by itself', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetched = vi.spyOn(globalThis, 'fetch')
    const internal = 'http://169.254.169.254/latest'
    const options = {
      graph: {
        nodes: [
          node('inline', -100, { radius: 30, image: redImage }),
          node('remote', 100, { radius: 30, image: internal }),
          node('icon', 0, { radius: 30, icon: 'M2 2H22V22H2Z', fill: '#fff' })
        ]
      },
      viewport: { center: { x: 0, y: 0 }, zoom: 1 },
      width: 400,
      height: 100,
      pixelRatio: 1,
      canvas
    }
    const picture = await renderGraphToImage(options)
    expect(await pixel(picture.data, 100, 50)).toEqual([255, 0, 0, 255])
    expect((await pixel(picture.data, 200, 50))[0]).toBeLessThan(60)
    expect(picture.missingImages).toEqual([internal])
    expect(fetched).not.toHaveBeenCalled()

    const loadImage = vi.fn(async () =>
      new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9" fill="#0000ff"/></svg>'
      )
    )
    const loaded = await renderGraphToImage({ ...options, loadImage })
    expect(loadImage).toHaveBeenCalledTimes(1)
    expect(loaded.missingImages).toEqual([])
    expect(await pixel(loaded.data, 300, 50)).toEqual([0, 0, 255, 255])

    const svg = await renderGraphToSvg({ ...options, canvas: undefined })
    expect(svg.missingImages).toEqual([redImage, internal])
    vi.restoreAllMocks()
  })

  it('knows the size of an image before it unpacks it', async () => {
    const url = (type: string, bytes: Uint8Array) =>
      `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`
    const draw = async (image: string) => {
      const loadImage = vi.fn(canvas.loadImage)
      const picture = await renderGraphToImage({
        graph: { nodes: [node('a', 0, { image })] },
        canvas: { ...canvas, loadImage } as unknown as GraphServerCanvas
      })
      return [loadImage.mock.calls.length, picture.missingImages.length]
    }
    const small = canvas.createCanvas(37, 21)
    const formats = {
      png: small.toBuffer('image/png'),
      jpeg: small.toBuffer('image/jpeg'),
      webp: small.toBuffer('image/webp'),
      gif: small.toBuffer('image/gif'),
      avif: small.toBuffer('image/avif')
    }
    for (const [type, bytes] of Object.entries(formats))
      expect([type, ...(await draw(url(type, bytes)))]).toEqual([type, 1, 0])

    // The same file with another size in its header, as an attacker writes it.
    const huge = Buffer.from(formats.png)
    huge.writeUInt32BE(60_000, 16)
    huge.writeUInt32BE(60_000, 20)
    expect(await draw(url('png', huge))).toEqual([0, 1])
    expect(await draw(url('x-unknown', Buffer.from('what is this')))).toEqual([
      0, 1
    ])
  })

  it('uses each font only for its own picture', async () => {
    const families = () =>
      canvas.GlobalFonts.families.map(({ family }) => family).sort()
    const before = families()
    const options = {
      graph: { nodes: [node('n', 0, { fitLabel: true }, 'mmmmmmmmmm')] },
      canvas,
      trim: true
    }
    const [one, two, again] = await Promise.all([
      renderGraphToImage({ ...options, fonts: [regular] }),
      renderGraphToImage({
        ...options,
        fonts: [{ data: trueType, family: 'Body' }]
      }),
      renderGraphToImage({ ...options, fonts: [regular] })
    ])
    expect(two.missingCharacters).toBe('m')
    expect(again.dataUrl).toBe(one.dataUrl)
    expect(families()).toEqual(before)
  })

  it('explains what is missing', async () => {
    await expect(renderGraphToImage({ graph: pair } as never)).rejects.toThrow(
      '@napi-rs/canvas'
    )
    const bare: GraphServerCanvas = {
      createCanvas: canvas.createCanvas,
      loadImage: canvas.loadImage,
      Path2D: canvas.Path2D,
      GlobalFonts: { families: [], register: () => null, remove: () => true }
    }
    await expect(
      renderGraphToImage({ graph: pair, canvas: bare })
    ).rejects.toThrow('This machine has no fonts')
  })

  it('stops when asked to, and the next picture still works', async () => {
    await expect(
      renderGraphToImage({ graph: pair, canvas, signal: AbortSignal.abort() })
    ).rejects.toThrow('aborted')
    const stop = new AbortController()
    const stuck = renderGraphToImage({
      graph: { nodes: [node('a', 0, { image: 'https://example.com/a.png' })] },
      canvas,
      signal: stop.signal,
      loadImage: () => new Promise(() => {})
    })
    const next = renderGraphToImage({ graph: pair, canvas })
    setTimeout(() => stop.abort(new Error('Too slow')), 20)
    await expect(stuck).rejects.toThrow('Too slow')
    expect((await next).width).toBe(1600)
  })
})

it('the example puts the picture into an e-mail', async () => {
  const { svg, png } = await drawJobs([regular])
  expect(svg.svg).toContain('Load payments')
  expect(svg.svg).toContain('#dc2626')
  const mail: string = createMail(png)
  expect(mail).toContain('src="cid:graph"')
  const encoded = mail.split('filename="graph.png"\r\n\r\n')[1]!.split('--')[0]!
  expect(new Uint8Array(Buffer.from(encoded, 'base64'))).toEqual(png.data)
})
