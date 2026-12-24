import type { GraphAttributes, Point } from '@graphspotlight/core'
import { fail, numberText, type Notices, type Owner } from './shared.js'

export const VIZ_NS = 'http://gexf.net/1.3/viz'
/** Style attribute read by the renderer. Named here to keep Core the only dependency. */
const STYLE_ATTRIBUTE = 'graphora:style'

type Domain = 'node' | 'edge'
/** Fields of an exchange record that hold visual values. */
export interface Visuals {
  position?: Point
  attributes?: GraphAttributes
}
interface VizStyle {
  fill?: string
  stroke?: string
  radius?: number
  strokeWidth?: number
  shape?: string
}

const shapes: Readonly<Record<string, string>> = {
  disc: 'circle',
  square: 'square',
  triangle: 'triangle',
  diamond: 'diamond'
}
const number = (text: string | undefined): number | undefined =>
  text !== undefined &&
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim()) &&
  Number.isFinite(Number(text))
    ? Number(text)
    : undefined
const channel = (text: string | undefined): number | undefined => {
  const value = number(text)
  return Number.isInteger(value) && value! >= 0 && value! <= 255
    ? Math.abs(value!)
    : undefined
}

/** Store one viz element on its node or edge, or say why it was skipped. */
export function readViz(
  name: string,
  attributes: ReadonlyMap<string, string>,
  domain: Domain,
  record: Visuals & Owner,
  notices: Notices
): void {
  const skip = (message: string) =>
    notices.add('GEXF_UNSUPPORTED', message, record)
  const known: Record<string, readonly string[]> = {
    color: ['r', 'g', 'b', 'a', 'hex'],
    position: ['x', 'y', 'z'],
    size: ['value'],
    thickness: ['value'],
    shape: ['value']
  }
  if (
    !Object.hasOwn(known, name) ||
    (domain === 'node' ? name === 'thickness' : /^(position|size)$/.test(name))
  )
    return skip(`Skipped <viz:${name}> in <${domain}>.`)
  for (const key of attributes.keys())
    if (!known[name]!.includes(key))
      skip(`Skipped attribute ${key} on <viz:${name}>.`)
  if (name === 'position') {
    const x = number(attributes.get('x')),
      y = number(attributes.get('y'))
    if (x === undefined || y === undefined || record.position)
      return skip('Skipped an incomplete or repeated <viz:position>.')
    record.position = Object.freeze({ x, y })
    if (number(attributes.get('z') ?? '0') !== 0)
      skip('Skipped the z coordinate of <viz:position>.')
    return
  }
  const text = attributes.get('value')
  let key: keyof VizStyle, value: string | number | undefined
  if (name === 'color') {
    key = domain === 'node' ? 'fill' : 'stroke'
    value = readColor(attributes)
  } else if (name === 'shape') {
    if (domain === 'edge') {
      if (text !== 'solid')
        skip(`Skipped the edge shape ${JSON.stringify(text)}.`)
      return
    }
    key = 'shape'
    value = Object.hasOwn(shapes, text ?? '') ? shapes[text!] : undefined
  } else {
    key = name === 'size' ? 'radius' : 'strokeWidth'
    const size = number(text)
    value = size !== undefined && size >= 0 ? size : undefined
  }
  const style = record.attributes?.[STYLE_ATTRIBUTE] as VizStyle | undefined
  if (value === undefined || style?.[key] !== undefined)
    return skip(`Skipped an unsupported or repeated <viz:${name}>.`)
  record.attributes = { [STYLE_ATTRIBUTE]: { ...style, [key]: value } }
}

function readColor(
  attributes: ReadonlyMap<string, string>
): string | undefined {
  const hex = attributes.get('hex')
  if (hex !== undefined && !attributes.has('r'))
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : undefined
  const rgb = ['r', 'g', 'b'].map((key) => channel(attributes.get(key))),
    alpha = number(attributes.get('a') ?? '1')
  if (rgb.includes(undefined) || alpha === undefined || alpha < 0 || alpha > 1)
    return undefined
  return alpha === 1
    ? '#' + rgb.map((value) => value!.toString(16).padStart(2, '0')).join('')
    : `rgba(${rgb.join(', ')}, ${Math.abs(alpha)})`
}

const invalid = (): never =>
  fail(
    'GEXF_UNSUPPORTED',
    'Only positions and the graphora:style fields fill, radius and shape of nodes or stroke and strokeWidth of edges can be exchanged. Colors need the form #rrggbb or rgba(r, g, b, a).'
  )

/** Defensive copy of the visual fields that GEXF can express. */
export function copyVisuals(
  item: Record<string, unknown>,
  domain: Domain,
  fields: (
    value: unknown,
    allowed: readonly string[]
  ) => Record<string, unknown>
): Visuals {
  const out: Visuals = {}
  if (item.position !== undefined && item.position !== null) {
    const { x, y } = fields(item.position, ['x', 'y'])
    if (!Number.isFinite(x) || !Number.isFinite(y))
      fail('GEXF_VALUE', 'Position needs finite x and y numbers.')
    out.position = Object.freeze({ x: x as number, y: y as number })
  }
  if (item.attributes !== undefined) {
    const raw = fields(item.attributes, [STYLE_ATTRIBUTE])[STYLE_ATTRIBUTE]
    if (raw !== undefined) {
      const style = fields(
        raw,
        domain === 'node'
          ? ['fill', 'radius', 'shape']
          : ['stroke', 'strokeWidth']
      )
      const copy: GraphAttributes = {}
      for (const [key, value] of Object.entries(style)) {
        if (value === undefined) continue
        const valid =
          key === 'radius' || key === 'strokeWidth'
            ? Number.isFinite(value) && (value as number) >= 0
            : key === 'shape'
              ? Object.values(shapes).includes(value as string)
              : typeof value === 'string' && colorAttributes(value)
        if (!valid) invalid()
        copy[key] = value as string | number
      }
      if (Object.keys(copy).length)
        out.attributes = Object.freeze({
          [STYLE_ATTRIBUTE]: Object.freeze(copy)
        })
    }
  }
  return out
}

function colorAttributes(value: string): Record<string, string> | undefined {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value)
  const parts = hex
    ? hex.slice(1).map((part) => String(parseInt(part, 16)))
    : /^rgba\((\d+), (\d+), (\d+), ([\d.e-]+)\)$/.exec(value)?.slice(1)
  if (!parts) return undefined
  const [r, g, b, a] = parts as [string, string, string, string?]
  const attributes = new Map(
    Object.entries({ r, g, b, ...(a === undefined ? {} : { a }) })
  )
  return readColor(attributes) === undefined
    ? undefined
    : Object.fromEntries(attributes)
}

/** The viz elements of a normalized item, in schema order. */
export function vizElements(
  item: Visuals,
  domain: Domain
): [string, Record<string, string>][] {
  const style = item.attributes?.[STYLE_ATTRIBUTE] as VizStyle | undefined,
    color = domain === 'node' ? style?.fill : style?.stroke,
    size = domain === 'node' ? style?.radius : style?.strokeWidth,
    shape = Object.keys(shapes).find((name) => shapes[name] === style?.shape),
    out: [string, Record<string, string>][] = []
  if (color !== undefined) out.push(['viz:color', colorAttributes(color)!])
  if (item.position)
    out.push([
      'viz:position',
      { x: numberText(item.position.x), y: numberText(item.position.y) }
    ])
  if (size !== undefined)
    out.push([
      domain === 'node' ? 'viz:size' : 'viz:thickness',
      { value: numberText(size) }
    ])
  if (domain === 'node' && shape !== undefined)
    out.push(['viz:shape', { value: shape }])
  return out
}
