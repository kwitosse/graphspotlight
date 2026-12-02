import type { GraphAttributes } from './types.js'

/** Positive world dimensions declared by the source application. */
export function getSourceNodeSize(
  attributes: Readonly<GraphAttributes>
): { readonly width: number; readonly height: number } | undefined {
  const size = attributes['graphora:nodeSize']
  if (
    !size ||
    typeof size !== 'object' ||
    !('width' in size) ||
    !('height' in size)
  )
    return undefined
  const { width, height } = size
  if (
    typeof width !== 'number' ||
    !Number.isFinite(width) ||
    width <= 0 ||
    typeof height !== 'number' ||
    !Number.isFinite(height) ||
    height <= 0
  )
    return undefined
  return size as { readonly width: number; readonly height: number }
}
