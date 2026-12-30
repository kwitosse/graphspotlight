// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createGraphEngine,
  getDownloadMenuItems,
  type GraphEngine
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  type GraphImageExport,
  type GraphSvgExport
} from '@graphspotlight/renderer'

const node = { id: 'web', position: { x: 0, y: 0 } }
const background = { type: 'canvas' } as Parameters<
  typeof getDownloadMenuItems
>[1]
let engine: GraphEngine
let renderer: CanvasGraphRenderer
let saved: { name: string; href: string }[]

beforeEach(() => {
  renderer = new CanvasGraphRenderer()
  engine = createGraphEngine({ graph: { nodes: [node], edges: [] }, renderer })
  saved = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    saved.push({ name: this.download, href: this.getAttribute('href')! })
  })
})
afterEach(() => {
  engine.destroy()
  vi.restoreAllMocks()
})

describe('getDownloadMenuItems', () => {
  it('saves the whole graph as PNG and SVG', () => {
    const image = vi
      .spyOn(renderer, 'exportImage')
      .mockReturnValue({ dataUrl: 'data:image/png,1' } as GraphImageExport)
    const svg = vi
      .spyOn(renderer, 'exportSvg')
      .mockReturnValue({ dataUrl: 'data:image/svg+xml,2' } as GraphSvgExport)
    const entries = getDownloadMenuItems(engine, background)
    expect(entries.map(({ label }) => label)).toEqual([
      'Download as PNG',
      'Download as SVG',
      'Download as PDF'
    ])
    expect(image).not.toHaveBeenCalled()
    for (const { onSelect } of entries.slice(0, 2)) onSelect()
    expect(saved).toEqual([
      { name: 'graph.png', href: 'data:image/png,1' },
      { name: 'graph.svg', href: 'data:image/svg+xml,2' }
    ])
    for (const spy of [image, svg])
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'graph', padding: 24 })
      )
  })

  describe('makes room for all names', () => {
    /** Leaves out `missing` names at each scale, or fails from a scale on. */
    function drawings(missing: Record<number, number>, size = 1000) {
      return vi
        .spyOn(renderer, 'exportSvg')
        .mockImplementation(({ scale } = {}) => {
          if (scale === 'fit')
            return { dataUrl: 'data:,fit', width: 9, height: 9 } as never
          const omittedLabelCount = missing[scale!]
          if (omittedLabelCount === undefined) throw new RangeError('Too large')
          return {
            dataUrl: `data:,${scale}`,
            width: size * scale!,
            height: size * scale!,
            omittedLabelCount
          } as GraphSvgExport
        })
    }
    function save(type: 'png' | 'svg') {
      getDownloadMenuItems(engine, background)[
        type === 'png' ? 0 : 1
      ]!.onSelect()
      return saved.at(-1)!.href
    }

    it('with the smallest scale that shows them', () => {
      const svg = drawings({ 1: 40, 1.5: 3, 2: 0, 3: 0 })
      expect(save('svg')).toBe('data:,2')
      expect(svg).toHaveBeenCalledTimes(3)
    })

    it('with the best scale that the limits allow', () => {
      drawings({ 1: 40, 1.5: 3 })
      expect(save('svg')).toBe('data:,1.5')
      drawings({ 1: 40, 1.5: 3, 2: 3, 3: 3 })
      expect(save('svg')).toBe('data:,1.5')
      drawings({})
      expect(save('svg')).toBe('data:,fit')
    })

    it('in a PNG, less sharp when it gets large', () => {
      const image = vi
        .spyOn(renderer, 'exportImage')
        .mockReturnValue({ dataUrl: 'data:image/png,' } as GraphImageExport)
      const call = () => {
        save('png')
        return image.mock.lastCall![0]
      }
      drawings({ 1: 1, 1.5: 0 })
      expect(call()).toMatchObject({ pixelRatio: 2, scale: 1.5 })
      drawings({ 1: 1, 1.5: 0 }, 3000)
      expect(call()).toMatchObject({ pixelRatio: 1, scale: 1.5 })
      drawings({ 1: 1, 1.5: 0 }, 9000)
      expect(call()).toMatchObject({ pixelRatio: 1, scale: 'fit' })
    })

    it('and saves a smaller PNG when the browser cannot make a large one', () => {
      drawings({ 1: 0 })
      vi.spyOn(renderer, 'exportImage').mockImplementation(
        ({ maxDimension } = {}) => {
          if (maxDimension) throw new Error('Bitmap export failed.')
          return { dataUrl: 'data:image/png,small' } as GraphImageExport
        }
      )
      expect(save('png')).toBe('data:image/png,small')
    })
  })

  it('saves a PDF with the name of the file as its title', async () => {
    vi.spyOn(renderer, 'exportSvg').mockReturnValue({
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20" width="40" height="20"><rect width="40" height="20" fill="#336699"/></svg>',
      width: 40,
      height: 20,
      viewBox: { x: 0, y: 0, width: 40, height: 20 }
    } as unknown as GraphSvgExport)
    const files: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => {
      files.push(file as Blob)
      return 'blob:1'
    })
    getDownloadMenuItems(engine, background, { fileName: 'services' })
      .at(-1)!
      .onSelect()
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved).toEqual([{ name: 'services.pdf', href: 'blob:1' }])
    const text = await files[0]!.text()
    expect(text).toMatch(/^%PDF-/)
    expect(text).toContain('/Title')
  })

  it('takes a file name and other texts', () => {
    vi.spyOn(renderer, 'exportSvg').mockReturnValue({
      dataUrl: 'data:,'
    } as GraphSvgExport)
    const [png, svg] = getDownloadMenuItems(engine, background, {
      fileName: 'services',
      labels: { png: 'Als Bild sichern' }
    })
    expect(png!.label).toBe('Als Bild sichern')
    svg!.onSelect()
    expect(saved[0]!.name).toBe('services.svg')
  })

  it('has no entries on a node or for an empty graph', () => {
    const [web] = engine.snapshot().nodes
    expect(
      getDownloadMenuItems(engine, {
        type: 'node',
        node: web!
      } as Parameters<typeof getDownloadMenuItems>[1])
    ).toEqual([])
    engine.destroy()
    engine = createGraphEngine({
      graph: { nodes: [], edges: [] },
      renderer: new CanvasGraphRenderer()
    })
    expect(getDownloadMenuItems(engine, background)).toEqual([])
  })

  it('leaves out what the renderer cannot save', () => {
    Object.assign(renderer, { exportSvg: undefined })
    expect(
      getDownloadMenuItems(engine, background).map(({ label }) => label)
    ).toEqual(['Download as PNG'])
  })
})
