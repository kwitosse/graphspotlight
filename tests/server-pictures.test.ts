import { createOutlineLayer } from '@graphspotlight/engine'
import {
  renderGraphToImage,
  renderGraphToSvg,
  type GraphImagePicture,
  type GraphImagePictureOptions,
  type GraphServerCanvas,
  type GraphServerFont,
  type GraphServerImageLoader,
  type GraphServerTextMeasure,
  type GraphServerTextStyle,
  type GraphSvgPicture,
  type GraphSvgPictureOptions
} from '@graphspotlight/engine/server'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { createHtmlNodeLayer } from '@graphspotlight/renderer'
import { describe, expect, it, vi } from 'vitest'

// These cases also run on the website. Those that need files, fonts or a canvas
// of the server are in server-images.test.ts.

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
const bytesOf = (base64: string) =>
  Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))

/** A font with the letters A and B, as a WOFF file. */
const font: GraphServerFont = {
  data: bytesOf(
    'd09GRgABAAAAAALIAAoAAAAAAyAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABPUy8yAAABZAAAACQAAABgQTpyU2NtYXAAAAGgAAAAPwAAAFBiFtEvZ2x5ZgAAAfAAAABwAAAAksHlGZ9oZWFkAAAA9AAAADYAAAA2YstEAGhoZWEAAAEsAAAAHAAAACQHCgMnaG10eAAAAYgAAAAXAAAAGA5CAABsb2NhAAAB4AAAAA4AAAAOAJIAbW1heHAAAAFIAAAAHAAAACAADAAPbmFtZQAAAmAAAABZAAAAafQ0/OBwb3N0AAACvAAAAAwAAAAgAAMAAAABAAAAAQAAAVFXDF8PPPUAAQPoAAAAAAAAAAAAAAAAAAAAAAAA/5wDtgOEAAAAAwACAAAAAAAAeJxjYGRgYG75bwEkXzAwgNgMjAyogA0AVfIDOXicY2BkYGBgY2BhYGTgYGACQmTAxMAIAAJTABx4nGNgZkpgnMDAysDCQBgwI6uyBwIg5WiwGqd6BQYGAKJHAz94nGP8wsDAFIHAjHEMDMwvGBgAK1IDTgB4nGNgYGBiYGBgBmIRIMkIplkYbIA0FwMHUI6JwYlhC8NBg9X//wPFHBHs/37/nc5HAXVwMcAAIwMLAJ0bDW4AAAAADAAZACUAMAA8AEkAAHicY2BkAALGL0x7GJgZGAwFFQVB7L8uDIwMRgwMTGoQcWOguBFUAihzgukd4wTmFpCMsKmx6Akgf9q0//8hOoDiagwgU9kYmEBGg83XYdSBmw9k/7sCMv//HOZtzEEgcXGQ+cwtKczb/ngBAEFHHUl4nC2IQQqAIAAERxOiDkHQA7z0hR7QE8IPeBAvgqAGPj+V5jDsLKC4EHQE63BHMreaEGppz8H+b8nGaVwu+o7V5cf5N9iEwZEpaG4iddTT7HkJWNIHw0cN/gAAAHicY2BmwAsAAH0ABA=='
  ),
  family: 'Body',
  weight: 700
}

/** Stands in for `@napi-rs/canvas` and records what it gets. */
function createStandIn() {
  const texts: string[] = []
  const sizes: string[] = []
  const registered: unknown[] = []
  const loaded: Uint8Array[] = []
  const families: object[] = []
  const createContext = () =>
    new Proxy({} as Record<PropertyKey, unknown>, {
      get: (state, key) =>
        key in state
          ? state[key]
          : key === 'measureText'
            ? (text: string) => ({ width: text.length * 7 })
            : (value: unknown) => {
                if (key === 'fillText') texts.push(String(value))
              }
    })
  const canvas: GraphServerCanvas = {
    createCanvas() {
      const context = createContext()
      return {
        width: 1,
        height: 1,
        getContext: () => context,
        toDataURL(this: { width: number; height: number }, type: string) {
          sizes.push(`${this.width}x${this.height}`)
          return `data:${type};base64,${btoa('picture')}`
        }
      }
    },
    async loadImage(data) {
      loaded.push(data)
      return { width: 20, height: 10 }
    },
    GlobalFonts: {
      families,
      register(data, family, descriptors) {
        registered.push([data, family, descriptors?.weight])
        const key = {}
        families.push(key)
        return key
      },
      remove: (key) => families.splice(families.indexOf(key), 1).length === 1
    },
    Path2D: class {}
  }
  return { canvas, texts, sizes, registered, loaded, families }
}

describe('SVG without a browser', () => {
  it('returns the picture with its size and what is missing', async () => {
    const picture: GraphSvgPicture = await renderGraphToSvg({ graph: pair })
    expect(picture).toMatchObject({
      width: 800,
      height: 600,
      type: 'image/svg+xml',
      omittedLayerIds: [],
      missingImages: [],
      missingCharacters: ''
    })
    // The whole graph is in view, in its middle.
    expect(placeOf(picture.svg, 'a') + placeOf(picture.svg, 'b')).toBeCloseTo(
      800
    )
  })

  it('places nodes without positions, always in the same way', async () => {
    const graph = {
      nodes: Array.from({ length: 12 }, (_, id) => ({ id, label: `n${id}` })),
      edges: Array.from({ length: 11 }, (_, id) => ({
        source: id >> 1,
        target: id + 1
      }))
    }
    const [one, two, layered] = await Promise.all([
      renderGraphToSvg({ graph }),
      renderGraphToSvg({ graph }),
      renderGraphToSvg({
        graph,
        layout: createHierarchicalLayout(),
        layoutOptions: { fitToView: { padding: 90 } },
        width: 500,
        height: 400
      })
    ])
    expect(two.svg).toBe(one.svg)
    expect(new Set(one.svg.match(/<tspan x="[^"]+" y="[^"]+"/g)).size).toBe(12)
    expect(layered.svg).not.toBe(one.svg)
    expect([layered.width, layered.height]).toEqual([500, 400])
    for (const [, x] of layered.svg.matchAll(/<tspan x="([^"]+)"/g)) {
      expect(Number(x)).toBeGreaterThan(89)
      expect(Number(x)).toBeLessThan(411)
    }
  })

  it('keeps the camera that the app sets, and trims empty sides', async () => {
    const viewport = { center: { x: -100, y: 0 }, zoom: 1 }
    const { svg } = await renderGraphToSvg({ graph: pair, viewport })
    expect(placeOf(svg, 'a')).toBe(400)
    expect(placeOf(svg, 'b')).toBe(600)
    const trimmed = await renderGraphToSvg({
      graph: pair,
      viewport,
      trim: true
    })
    expect(trimmed.width).toBeLessThan(300)
    expect(trimmed.height).toBeLessThan(120)
  })

  it('draws groups, layers and style rules, and lists HTML layers', async () => {
    const graph = {
      nodes: [node('a', -200), node('b', 0), node('c', 200)],
      edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' }
      ]
    }
    const options: GraphSvgPictureOptions = {
      graph,
      groups: [{ id: 'team', label: 'Checkout team', nodeIds: ['a', 'b'] }],
      styleRules: {
        nodes: [
          {
            id: 'c',
            when: ({ id }) => id === 'c',
            appearance: { node: { fill: '#123456' } }
          }
        ]
      },
      layers: () => [
        createOutlineLayer({
          outlines: [{ id: 'mark', nodeIds: ['c'], label: 'Watch this' }]
        }),
        createHtmlNodeLayer({
          id: 'cards',
          nodes: () => [],
          mount: () => ({ update() {}, dispose() {} })
        } as never)
      ]
    }
    const picture = await renderGraphToSvg(options)
    expect(picture.svg).toContain('Checkout team')
    expect(picture.svg).toContain('Watch this')
    expect(picture.svg).toContain('fill="#123456"')
    expect(picture.omittedLayerIds).toEqual(['cards'])
    const closed = await renderGraphToSvg({
      ...options,
      layers: undefined,
      collapsedGroupIds: ['team']
    })
    expect(closed.svg).not.toContain('>a</tspan>')
    expect(closed.svg).toContain('Checkout team')
  })

  it('makes nodes as wide as the text that the app measures', async () => {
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
    // 8 and 20 units for each letter.
    const styles: GraphServerTextStyle[] = []
    const fixed: GraphServerTextMeasure = (text) => text.length * 20
    const narrow = await width({
      measureText: (text, style) => {
        styles.push(style)
        return text.length * 8
      }
    })
    const wide = await width({ measureText: fixed })
    expect(wide - narrow).toBe(8 * 12)
    expect(styles[0]).toEqual({
      fontFamily: 'system-ui, sans-serif',
      fontSize: 12,
      fontWeight: 500
    })
    await expect(width({ measureText: () => NaN })).rejects.toThrow(
      'measureText must return a width'
    )
  })

  it('reports drawings and images that need a canvas', async () => {
    const image = 'https://example.com/logo.png'
    const options: GraphSvgPictureOptions = {
      graph: { nodes: [node('a', -100), node('b', 100, { image })] },
      visuals: {
        node: ({ id }) =>
          id === 'a'
            ? {
                bounds: () => ({ minX: -10, minY: -10, maxX: 10, maxY: 10 }),
                hitTest: () => true,
                draw: (context) => context.fillRect(-10, -10, 20, 20)
              }
            : null
      }
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const picture = await renderGraphToSvg(options)
    warn.mockRestore()
    expect(picture.omittedVisuals.map(({ ownerId }) => ownerId)).toEqual([
      'a',
      'b'
    ])
    expect(picture.missingImages).toEqual([image])
    await expect(
      renderGraphToSvg({ ...options, unsupportedVisuals: 'raster' })
    ).rejects.toThrow('needs the canvas option')
    await expect(renderGraphToImage({ graph: pair } as never)).rejects.toThrow(
      '@napi-rs/canvas'
    )
  })

  it('stops when asked to', async () => {
    await expect(
      renderGraphToSvg({ graph: pair, signal: AbortSignal.abort() })
    ).rejects.toThrow('aborted')
  })
})

describe('Images without a browser', () => {
  it('gives fonts and images to the canvas package and takes the fonts back', async () => {
    const { canvas, texts, sizes, registered, loaded, families } =
      createStandIn()
    // The start of a GIF with one pixel.
    const logo = new TextEncoder().encode('GIF89a\u0001\0\u0001\0')
    const loadImage: GraphServerImageLoader = vi.fn(async () => logo)
    const options: GraphImagePictureOptions = {
      graph: {
        nodes: [
          node('A', -100, undefined, 'AB'),
          node('B', 100, { image: 'logo.png' }, 'Bé')
        ]
      },
      canvas,
      fonts: [font],
      loadImage,
      width: 300,
      height: 200,
      pixelRatio: 3
    }
    const picture: GraphImagePicture = await renderGraphToImage(options)
    expect(picture).toMatchObject({
      type: 'image/png',
      width: 900,
      height: 600,
      displayWidth: 300,
      missingImages: [],
      missingCharacters: 'é'
    })
    expect(picture.data).toEqual(bytesOf(btoa('picture')))
    expect(sizes).toEqual(['900x600'])
    expect(texts).toEqual(expect.arrayContaining(['AB', 'Bé']))
    expect(registered).toEqual([[font.data, font.family, String(font.weight)]])
    expect(families).toEqual([])
    expect(loadImage).toHaveBeenCalledTimes(1)
    expect(loaded).toEqual([logo])
  })

  it('needs a font to paint text', async () => {
    const { canvas } = createStandIn()
    await expect(renderGraphToImage({ graph: pair, canvas })).rejects.toThrow(
      'This machine has no fonts'
    )
    // An SVG takes only images from the package, and the font only for widths.
    const { svg } = await renderGraphToSvg({
      graph: pair,
      canvas,
      fonts: [font]
    })
    expect(svg).toContain('"Body"'.replaceAll('"', '&quot;'))
  })
})
