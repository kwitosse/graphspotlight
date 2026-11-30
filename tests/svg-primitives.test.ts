import { describe, expect, it } from 'vitest'
import {
  SvgWriter,
  svgPath,
  type GraphSvgPrimitive
} from '../packages/renderer/src/svg-primitives.js'
import { SvgPathBuilder } from '../packages/renderer/src/svg-export.js'

describe('bounded safe SVG primitives', () => {
  it('escapes text and font attributes while emitting only fixed attributes', () => {
    const writer = new SvgWriter(100, 10000)
    writer.primitives([
      {
        type: 'text',
        x: 0,
        y: 0,
        text: '<&"\' 😀',
        fontFamily: 'x" onload="alert(1)',
        fill: '#fff',
        onclick: 'evil()'
      } as unknown as GraphSvgPrimitive
    ])
    expect(writer.toString()).toContain('&lt;&amp;&quot;&apos; 😀')
    expect(writer.toString()).toContain(
      'font-family="x&quot; onload=&quot;alert(1)"'
    )
    expect(writer.toString()).not.toContain('onclick=')
    expect(writer.toString()).not.toContain('<script')
  })
  it('rejects external resource paints, raw XML/path strings, scripts and invalid geometry', () => {
    for (const text of ['bad\u0000text', 'bad\ud800', 'bad\udc00'])
      expect(() =>
        new SvgWriter(10, 1000).primitives([{ type: 'text', x: 0, y: 0, text }])
      ).toThrow('SVG text')
    for (const primitive of [
      {
        type: 'rect',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        fill: 'url(https://evil.test/x)'
      },
      { type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, strokeLineCap: 'url(#x)' },
      { type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, strokeLineJoin: 'invalid' },
      { type: 'path', commands: 'M0 0 L1 1' },
      { type: 'script', text: 'alert(1)' },
      { type: 'circle', cx: NaN, cy: 0, r: 1 },
      { type: 'rect', x: 0, y: 0, width: -1, height: 1 },
      {
        type: 'image',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        href: 'https://evil.test/x.png'
      },
      {
        type: 'image',
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        href: 'data:image/svg+xml;base64,PHN2Zz4='
      }
    ])
      expect(() =>
        new SvgWriter(10, 1000).primitives([
          primitive as unknown as GraphSvgPrimitive
        ])
      ).toThrow()
  })
  it('enforces element, UTF-8 byte, path and embedded raster pixel ceilings', () => {
    const rect = { type: 'rect', x: 0, y: 0, width: 1, height: 1 } as const
    expect(() => new SvgWriter(1, 1000).primitives([rect, rect])).toThrow(
      'bounded primitive'
    )
    expect(() =>
      new SvgWriter(10, 100).primitives([
        { type: 'text', x: 0, y: 0, text: '😀'.repeat(30) }
      ])
    ).toThrow('limits')
    expect(() => svgPath([['A', 1, 1, 0, 2, 0, 1, 1]] as never)).toThrow('arc')
    expect(() =>
      svgPath(Array.from({ length: 10001 }, () => ['Z'] as const))
    ).toThrow('command limit')
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
    const writer = new SvgWriter(10, 10000, 1)
    const image = { type: 'image', x: 0, y: 0, width: 1, height: 1 } as const
    writer.primitives([
      { ...image, href: png },
      { ...image, x: 4, width: 7, href: png.replace(/=+$/, ''), opacity: 0.5 }
    ])
    writer.appendRasterDefinitions()
    expect(writer.rasterCount).toBe(2)
    expect(writer.toString().match(/<image /g)).toHaveLength(1)
    expect(writer.toString()).toContain(
      '<use x="4" y="0" width="7" height="1" href="#graphora-raster-0" opacity="0.5">'
    )
    // A distinct GIF with the same decoded dimensions counts separately.
    const gif =
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    expect(() => writer.primitives([{ ...image, href: gif }])).toThrow(
      'pixel budget'
    )
    const elementLimited = new SvgWriter(3, 10000)
    elementLimited.primitives([{ ...image, href: png }])
    expect(() => elementLimited.appendRasterDefinitions()).toThrow('limits')
    expect(() =>
      new SvgWriter(10, 200).primitives([{ ...image, href: png }])
    ).toThrow('byte limits')
    // A tiny payload claiming a very large decoded PNG must reject before reopening.
    const header = Uint8Array.from(atob(png.split(',')[1]), (char) =>
      char.charCodeAt(0)
    )
    header.set([0, 1, 0, 0], 16)
    const oversized =
      'data:image/png;base64,' + btoa(String.fromCharCode(...header))
    expect(() =>
      new SvgWriter(10, 10000).primitives([
        { type: 'image', x: 0, y: 0, width: 1, height: 1, href: oversized }
      ])
    ).toThrow('raster limits')
  })
  it('traces full circles with two arcs and preserves counterclockwise loop sweeps', () => {
    const circle = new SvgPathBuilder()
    circle.arc(10, 20, 5, 0, Math.PI * 2)
    expect(
      circle.commands.filter((command) => command[0] === 'A')
    ).toHaveLength(2)
    const loop = new SvgPathBuilder()
    loop.arc(0, 0, 5, 0.2, Math.PI - 0.2, true)
    const arc = loop.commands.find((command) => command[0] === 'A')!
    expect(arc[4]).toBe(1)
    expect(arc[5]).toBe(0)
  })
})
