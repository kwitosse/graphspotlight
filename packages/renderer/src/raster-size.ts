export interface RasterSize {
  readonly type: 'png' | 'gif' | 'jpeg' | 'webp'
  readonly width: number
  readonly height: number
}

/**
 * Reads the size of an image from its first bytes, without decoding it. A file
 * of a few kilobytes can name a size that takes gigabytes of memory. Undefined
 * for other formats and broken files. `at` returns NaN or undefined after the
 * end.
 */
export function readRasterSize(
  at: (index: number) => number
): RasterSize | undefined {
  const has = (index: number, text: string) =>
    [...text].every((letter, i) => at(index + i) === letter.charCodeAt(0))
  const big = (i: number) =>
    at(i) * 16777216 + at(i + 1) * 65536 + at(i + 2) * 256 + at(i + 3)
  const little = (i: number) => at(i) + at(i + 1) * 256 + at(i + 2) * 65536
  const result = (type: RasterSize['type'], width: number, height: number) =>
    Number.isSafeInteger(width) && Number.isSafeInteger(height)
      ? { type, width, height }
      : undefined

  if (has(1, 'PNG') && has(12, 'IHDR')) return result('png', big(16), big(20))
  if (has(0, 'GIF87a') || has(0, 'GIF89a'))
    return result('gif', at(6) + at(7) * 256, at(8) + at(9) * 256)
  if (at(0) === 255 && at(1) === 216) {
    let offset = 2
    while (at(offset++) === 255) {
      while (at(offset) === 255) offset++
      const marker = at(offset++)
      if (marker === 217 || marker === 218) break
      const length = at(offset) * 256 + at(offset + 1)
      if (!(length >= 2)) break
      // Every kind of frame. 196, 200 and 204 are tables.
      if (
        (marker >= 192 && marker <= 207 && marker % 4 !== 0) ||
        marker === 192
      )
        return result(
          'jpeg',
          at(offset + 5) * 256 + at(offset + 6),
          at(offset + 3) * 256 + at(offset + 4)
        )
      offset += length
    }
    return undefined
  }
  if (has(0, 'RIFF') && has(8, 'WEBP')) {
    if (has(12, 'VP8X')) return result('webp', little(24) + 1, little(27) + 1)
    if (has(12, 'VP8 ') && at(23) === 157 && at(24) === 1 && at(25) === 42)
      return result(
        'webp',
        (at(26) + at(27) * 256) & 16383,
        (at(28) + at(29) * 256) & 16383
      )
    if (has(12, 'VP8L') && at(20) === 47)
      return result(
        'webp',
        1 + at(21) + ((at(22) & 63) << 8),
        1 + (at(22) >> 6) + (at(23) << 2) + ((at(24) & 15) << 10)
      )
  }
  return undefined
}
