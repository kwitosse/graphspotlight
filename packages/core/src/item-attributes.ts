import type { GraphAttributes, RawEdge, RawNode } from './types.js'

/** The renderer reads the look of one item from this attribute. */
const STYLE_ATTRIBUTE = 'graphora:style'
/** Apps can make up colors without end. */
const MOST_LOOKS = 1000

/** Items with the same look share its attributes, like a loaded list does. */
const looks = new Map<string, Readonly<GraphAttributes>>()

/**
 * The attributes of an item, with the short fields `type`, `color` and `size`
 * in the places where everything else reads them. What `attributes` says wins.
 *
 * @hidden
 */
export function readItemAttributes(
  item: RawNode | RawEdge
): GraphAttributes | undefined {
  const { attributes, color } = item
  const isNode = !('source' in item)
  const size = isNode ? (item as RawNode).size : undefined
  const type = isNode ? (item as RawNode).type : undefined
  if (color === undefined && size === undefined && type === undefined)
    return attributes
  const look = lookOf(
    isNode ? 'fill' : 'stroke',
    typeof color === 'string' && color.trim() ? color : undefined,
    typeof size === 'number' && size > 0 && size < Infinity ? size : undefined,
    typeof type === 'string' && type ? type : undefined
  )
  if (!attributes || typeof attributes !== 'object') return attributes ?? look
  const own = attributes[STYLE_ATTRIBUTE]
  const style = look[STYLE_ATTRIBUTE]
  return style &&
    typeof style === 'object' &&
    own &&
    typeof own === 'object' &&
    !Array.isArray(own)
    ? {
        ...look,
        ...attributes,
        [STYLE_ATTRIBUTE]: { ...style, ...own }
      }
    : { ...look, ...attributes }
}

function lookOf(
  paint: 'fill' | 'stroke',
  color: string | undefined,
  size: number | undefined,
  type: string | undefined
): Readonly<GraphAttributes> {
  const key = JSON.stringify([paint, color, size, type])
  let look = looks.get(key)
  if (!look) {
    look = Object.freeze({
      ...(type !== undefined && { type }),
      ...((color !== undefined || size !== undefined) && {
        [STYLE_ATTRIBUTE]: Object.freeze({
          ...(color !== undefined && { [paint]: color }),
          ...(size !== undefined && { radius: size / 2 })
        })
      })
    })
    if (looks.size >= MOST_LOOKS) looks.clear()
    looks.set(key, look)
  }
  return look
}
