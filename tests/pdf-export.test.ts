import { describe, expect, it } from 'vitest'
import {
  addWatermark,
  CanvasGraphRenderer,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  createViewport,
  type RenderSnapshot
} from '@graphspotlight/renderer'
import {
  exportGraphPdf,
  type GraphPdfExport,
  type GraphPdfExportOptions,
  type GraphPdfFont,
  type GraphPdfPageOptions,
  type GraphPdfSource,
  type GraphPdfTextPicture
} from '@graphspotlight/renderer/pdf'

/** An OpenType font with boxes for A and B. Storybook allows no local imports. */
const boxes = Uint8Array.from(
  atob(
    'T1RUTwAJAIAAAwAQQ0ZGION5OpgAAAI8AAAAsU9TLzJBOnJTAAABAAAAAGBjbWFwYhbRLwAA' +
      'AcwAAABQaGVhZGLNRAAAAACcAAAANmhoZWEHCgMnAAAA1AAAACRobXR4DkIAAAAAAvAAAAAY' +
      'bWF4cAAGUAAAAAD4AAAABm5hbWX0NPzgAAABYAAAAGlwb3N0AAMAAAAAAhwAAAAgAAEAAAAB' +
      'AAAAl7sTXw889QADA+gAAAAAAAAAAAAAAAAAAAAAAAD/nAO2A4QAAAADAAIAAAAAAAAAAQAA' +
      'A4T/OAAAA+gAAAAAA4QAAQAAAAAAAAAAAAAAAAAAAAYAAFAAAAYAAAADAmABkAAFAAQAAAAA' +
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMABAAAAAAAAAAAAAA/Pz8/AAAAQTCr' +
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAQANgABAAAAAAABAAoAAAABAAAAAAAC' +
      'AAcACgADAAEECQABABQAEQADAAEECQACAA4AJVRlc3QgQm94ZXNSZWd1bGFyAFQAZQBzAHQA' +
      'IABCAG8AeABlAHMAUgBlAGcAdQBsAGEAcgAAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAPAAA' +
      'AAoACAACAAIAQgC0AMEwq///AAAAQQC0AMEwq///AAD/Tv9Cz1oAAQAKAAAAAAAAAAAAAQAE' +
      'AAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAQBAAEBAQpUZXN0Qm94ZXMAAQEB' +
      'E/gdAosn+kr6GAXPD4v3RRLaEQADAQEHCRN1bnVzZWRrYVRlc3QgQm94ZXMAAAAAIgB9AKsB' +
      'hwGIAAYBAQ0ZKEBMWfiIixb5UPiI/VAHDvjsvRb5UPiI/VAHDvjs91z5ghX3Kvdc+yoHDvjs' +
      'vRb5UPiI/VAH+/L5ghX3Kvdc+yoHDvfyixb3wPfA+8AHDvp8vScV+kr6GP5KBw4AAAAB9AAA' +
      'AlgAAAJYAAACWAAAAV4AAAPoAAA='
  ),
  (character) => character.charCodeAt(0)
)

function renderer(): CanvasGraphRenderer {
  const createElement = () => ({
    width: 0,
    height: 0,
    style: {},
    parentNode: null,
    setAttribute() {},
    getContext: () =>
      new Proxy(
        {},
        {
          get: (_, key) =>
            key === 'measureText'
              ? (text: string) => ({
                  width: text.length * 8,
                  actualBoundingBoxAscent: 9,
                  actualBoundingBoxDescent: 3,
                  fontBoundingBoxAscent: 11,
                  fontBoundingBoxDescent: 3
                })
              : () => undefined
        }
      )
  })
  const result = new CanvasGraphRenderer({ pixelRatio: () => 1 })
  result.mount({
    style: {},
    appendChild() {},
    removeChild() {},
    ownerDocument: { createElement }
  } as unknown as HTMLElement)
  result.resize({ width: 300, height: 200 })
  return result
}

function snapshot(
  labels: readonly [string, string] = ['Checkout', 'Größe'],
  opacity = 1
): RenderSnapshot {
  const { node, edge, label } = DEFAULT_RENDER_THEME
  const nodes = labels.map((text, index) => ({
    id: 'n' + index,
    key: 'n' + index,
    label: text,
    attributes: {},
    position: { x: index * 120 - 60, y: 0 },
    size: { width: 40, height: 40 },
    radius: 20,
    needsLayout: false,
    selected: false,
    style: { ...node, stroke: '#112233', strokeWidth: 2, opacity }
  }))
  return {
    viewport: createViewport({ width: 300, height: 200 }),
    theme: DEFAULT_RENDER_THEME,
    interaction: DEFAULT_INTERACTION_RENDER_STATE,
    nodes,
    edges: [
      {
        id: 'e',
        key: 'e',
        sourceId: 'n0',
        targetId: 'n1',
        sourceKey: 'n0',
        targetKey: 'n1',
        sourcePoint: nodes[0].position,
        targetPoint: nodes[1].position,
        directed: true,
        attributes: {},
        selected: false,
        style: { ...edge, opacity }
      }
    ],
    labels: nodes.map((entry) => ({
      id: entry.id,
      key: entry.key,
      ownerType: 'node' as const,
      ownerId: entry.id,
      ownerKey: entry.key,
      text: entry.label,
      position: entry.position,
      style: label
    }))
  } as unknown as RenderSnapshot
}

/** The file as text, with every compressed stream opened. */
async function open(pdf: GraphPdfExport): Promise<string> {
  const bytes = new Uint8Array(await pdf.blob.arrayBuffer())
  const latin = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  let text = ''
  let position = 0
  for (const match of latin.matchAll(/<<([^\n]*)\/Length (\d+)>>\nstream\n/g)) {
    const start = match.index + match[0].length
    const end = start + Number(match[2])
    text += latin.slice(position, start)
    const data = match[1].includes('/FlateDecode')
      ? await new Response(
          new Blob([bytes.slice(start, end)])
            .stream()
            .pipeThrough(new DecompressionStream('deflate'))
        ).text()
      : latin.slice(start, end)
    text += data
    position = end
  }
  return text + latin.slice(position)
}

const hex = (text: string) =>
  Array.from(text, (character) =>
    character.charCodeAt(0).toString(16).padStart(2, '0')
  ).join('')

/** Gives Node.js a document that can measure and draw text. Browsers have one. */
function provideDocument(): () => void {
  if (typeof document !== 'undefined') return () => {}
  const createElement = () => {
    const canvas = { width: 0, height: 0 }
    const context = {
      canvas,
      measureText: (text: string) => ({
        width: text.length * 8,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: text.length * 8,
        actualBoundingBoxAscent: 9,
        actualBoundingBoxDescent: 3
      }),
      scale() {},
      fillText() {},
      strokeText() {},
      getImageData: (
        _x: number,
        _y: number,
        width: number,
        height: number
      ) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(128)
      })
    }
    return { getContext: () => context }
  }
  Object.assign(globalThis, { document: { createElement } })
  return () => {
    Reflect.deleteProperty(globalThis, 'document')
  }
}

describe('PDF export', () => {
  it('writes real text and vector shapes in a document with valid offsets', async () => {
    const canvas = renderer()
    canvas.render(snapshot())
    const options: GraphPdfExportOptions = { title: 'Übersicht' }
    const pdf = await exportGraphPdf(canvas, options)
    canvas.destroy()

    expect(pdf).toMatchObject({
      type: 'application/pdf',
      width: 225,
      height: 150,
      empty: false,
      scope: 'viewport',
      embeddedFonts: [],
      textPictures: [],
      omittedVisuals: []
    })
    expect(pdf).not.toHaveProperty('svg')
    expect(pdf.blob.type).toBe('application/pdf')
    const text = await open(pdf)
    expect(text).toContain('/MediaBox[0 0 225 150]')
    expect(text).toContain('/BaseFont/Helvetica')
    expect(text).toContain(`<${hex('Checkout')}> Tj`)
    expect(text).toContain(`<${hex('Größe')}> Tj`)
    expect(text).toContain('0.067 0.133 0.2 RG')
    expect(text).toContain('/Title<FEFF00DC0062')
    expect(text).not.toContain('/Subtype/Image')
    expect(text).not.toMatch(/NaN|Infinity|undefined/)

    const raw = await pdf.blob.arrayBuffer()
    const file = Array.from(new Uint8Array(raw), (byte) =>
      String.fromCharCode(byte)
    ).join('')
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(file)![1])
    expect(file.slice(start, start + 5)).toBe('xref\n')
    const offsets = [...file.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)]
    expect(offsets.length).toBeGreaterThan(5)
    offsets.forEach(([, offset], index) =>
      expect(file.slice(Number(offset))).toMatch(
        new RegExp(`^${index + 1} 0 obj\n`)
      )
    )
  })

  it('turns names outside like the drawing and the SVG', async () => {
    const base = snapshot()
    const labels = base.labels.map((label) =>
      label.ownerId === 'n1'
        ? {
            ...label,
            outward: Math.PI / 2,
            style: { ...label.style, placement: 'outside' as const }
          }
        : label
    )
    const canvas = renderer()
    canvas.render({ ...base, labels })
    expect(canvas.exportSvg({ scope: 'viewport' })).toMatchObject({
      svg: expect.stringMatching(/rotate\(90 210 /)
    })
    const text = await open(await exportGraphPdf(canvas))
    canvas.destroy()
    // A quarter turn, and no turn for the other name.
    expect(text).toMatch(/\b0 1 -1 0 [\d.]+ [\d.-]+ cm/)
    expect(text).toContain(`<${hex('Größe')}> Tj`)
  })

  it('takes a watermark that is added to the SVG', async () => {
    const canvas = renderer()
    canvas.render(snapshot())
    const marked: GraphPdfSource = {
      exportSvg: (options) =>
        addWatermark(canvas.exportSvg(options), { text: 'DRAFT' })
    }
    const text = await open(await exportGraphPdf(marked))
    canvas.destroy()
    expect(text).toContain(`<${hex('DRAFT')}> Tj`)
    expect(text).toContain('/ca 0.2')
  })

  it('fades edges without groups and a node with its outline as one', async () => {
    const canvas = renderer()
    canvas.render(snapshot(undefined, 0.25))
    const text = await open(await exportGraphPdf(canvas))
    canvas.destroy()
    // One group for each node. The line leaves out the area of its arrow.
    expect(
      text.match(/\/S\/Transparency\/CS\/DeviceRGB\/I true/g)
    ).toHaveLength(2)
    expect(text).toContain('/ca 0.25/CA 0.25')
    expect(text).toContain('W* n')
  })

  it('keeps the drawing of the moment in which it was called', async () => {
    const canvas = renderer()
    canvas.render(snapshot())
    const pending = exportGraphPdf(canvas)
    canvas.render(snapshot(['Later', 'Later']))
    const text = await open(await pending)
    canvas.destroy()
    expect(text).toContain(hex('Checkout'))
    expect(text).not.toContain(hex('Later'))
  })

  it('names the characters that no font has', async () => {
    const canvas = renderer()
    canvas.render(snapshot(['東京 Tokyo', 'B']))
    await expect(
      exportGraphPdf(canvas, { textFallback: 'error' })
    ).rejects.toThrow('missing: 東京')
    canvas.render(snapshot(['مرحبا', 'B']))
    await expect(
      exportGraphPdf(canvas, { textFallback: 'error' })
    ).rejects.toThrow('joins or reorders its letters')
    canvas.destroy()
  })

  it('embeds a font under the given family and weight', async () => {
    const canvas = renderer()
    canvas.render(snapshot(['AB', 'Checkout']))
    const font: GraphPdfFont = { data: boxes, family: 'Brand', weight: 600 }
    const pdf = await exportGraphPdf(canvas, { fonts: [font] })
    canvas.destroy()
    expect(pdf.embeddedFonts).toEqual(['Brand'])
    const text = await open(pdf)
    expect(text).toMatch(/\/BaseFont\/[A-Z]{6}\+Brand-600/)
    // The font has no letters for the other label.
    expect(text).toContain(`<${hex('Checkout')}> Tj`)
  })

  it('reports each text that became a picture and why', async () => {
    const canvas = renderer()
    canvas.render(snapshot(['東京 Tokyo', 'مرحبا']))
    const removeDocument = provideDocument()
    const pdf = await exportGraphPdf(canvas, { textFallback: 'image' }).finally(
      removeDocument
    )
    canvas.destroy()
    const [missing, complex] = pdf.textPictures
    expect(missing.text).toBe('東京 Tokyo')
    expect(missing.reason).toBe('missing-characters')
    expect(missing.missingCharacters).toBe('東京')
    expect(complex.text).toBe('مرحبا')
    expect(complex.reason).toBe('complex-script')
    expect(complex.missingCharacters).toBe('')
    expect(await open(pdf)).toContain('/Subtype/Image')
  })

  it('refuses sources and fonts that it cannot use', async () => {
    const unsupported: GraphPdfSource = {}
    await expect(exportGraphPdf(unsupported)).rejects.toThrow('not supported')
    await expect(exportGraphPdf({ exportSvg: () => null })).rejects.toThrow(
      'not ready'
    )
    const canvas = renderer()
    canvas.render(snapshot())
    const woff2: GraphPdfFont = {
      data: new TextEncoder().encode('wOF2' + '\0'.repeat(20))
    }
    await expect(exportGraphPdf(canvas, { fonts: [woff2] })).rejects.toThrow(
      'cannot be WOFF2'
    )
    await expect(
      exportGraphPdf(canvas, { fonts: [{ data: new Uint8Array(3) }] })
    ).rejects.toThrow('not a TTF, OTF or WOFF file')
    const pictures: readonly GraphPdfTextPicture[] = (
      await exportGraphPdf(canvas)
    ).textPictures
    expect(pictures).toEqual([])
    canvas.destroy()
  })

  describe('on several pages', () => {
    const paged = async (pages: GraphPdfPageOptions, extra = {}) => {
      const canvas = renderer()
      canvas.render(snapshot())
      const pdf = await exportGraphPdf(canvas, {
        scope: 'graph',
        scale: 4,
        pages,
        ...extra
      })
      return { pdf, text: await open(pdf) }
    }

    it('splits the drawing and marks the place of every page', async () => {
      const { pdf, text } = await paged({ format: 'a5' }, { scale: 8 })
      expect(pdf).toMatchObject({ width: 595.28, height: 419.53, rows: 1 })
      expect(pdf.columns).toBeGreaterThan(1)
      expect(text.match(/\/Type\/Page\//g)).toHaveLength(pdf.columns)
      expect(text).toContain(`/Count ${pdf.columns}>>`)
      expect(text).toContain('(A1) Tj')
      expect(text).toContain('(B1) Tj')
      // The drawing is in the file once, however many pages show it.
      expect(text.match(/\/Subtype\/Form\/BBox/g)).toHaveLength(1)
      expect(
        (await paged({ format: 'a5', marks: false }, { scale: 8 })).text
      ).not.toContain('(A1) Tj')
    })

    it('makes the drawing smaller for a number of pages', async () => {
      const { pdf, text } = await paged({ format: 'a5', maxPages: 1 })
      expect([pdf.columns, pdf.rows]).toEqual([1, 1])
      expect(text).not.toContain('(A1) Tj')
      const small = await paged({ maxPages: 1 }, { scale: 1 })
      // It never makes the drawing larger.
      expect(small.text).toMatch(/\n1 0 0 1 [\d.]+ [\d.]+ cm\n\/Drawing Do/)
    })

    it('leaves a border and repeats a strip on the next page', async () => {
      const format = { width: 300, height: 200 }
      const columns = { orientation: 'landscape', format } as const
      const { pdf, text } = await paged({ ...columns, margin: 30, overlap: 40 })
      expect(pdf.columns).toBeGreaterThan(1)
      expect(text).toContain('30 30 240 140 re W n')
      // Each page moves the drawing by what the one before did not share.
      const places = [...text.matchAll(/([-\d.]+) [-\d.]+ cm\n\/Drawing Do/g)]
      expect(Number(places[0]![1]) - Number(places[1]![1])).toBeCloseTo(200, 3)
    })

    it('keeps the orientation that you ask for', async () => {
      const { pdf } = await paged({
        format: { width: 500, height: 300 },
        orientation: 'portrait'
      })
      expect([pdf.width, pdf.height]).toEqual([300, 500])
    })

    it.each([
      [{ format: 'b9' }, 'Unknown PDF page format'],
      [{ format: { width: 10, height: 100 } }, '36 to 14,400'],
      [{ orientation: 'up' }, 'orientation'],
      [{ margin: 300 }, 'leave room'],
      [{ overlap: Number.NaN }, 'leave room'],
      [{ maxPages: 0 }, 'maxPages'],
      [{ format: { width: 60, height: 60 }, margin: 15, overlap: 10 }, 'limit']
    ])('rejects %j', async (pages, message) => {
      await expect(paged(pages as GraphPdfPageOptions)).rejects.toThrow(message)
    })
  })
})
