import { readRasterSize } from '@graphspotlight/renderer/internal'

/**
 * Pixels that an image takes when it is decoded. 0 for an SVG, which is only
 * drawn at the size of its node. Undefined for a format without a known size.
 */
export function pixelsOf(bytes: Uint8Array): number | undefined {
  const size =
    readRasterSize((index) => bytes[index]!) ??
    readBitmapSize(bytes) ??
    readAvifSize(bytes)
  if (size) return size.width * size.height
  const start = new TextDecoder().decode(bytes.subarray(0, 1024))
  return start.trimStart().startsWith('<') ? 0 : undefined
}

const viewOf = ({ buffer, byteOffset, byteLength }: Uint8Array) =>
  new DataView(buffer, byteOffset, byteLength)

function readBitmapSize(bytes: Uint8Array) {
  if (bytes[0] !== 0x42 || bytes[1] !== 0x4d || bytes.length < 26) return
  const view = viewOf(bytes)
  // A negative height means that the first row is at the top.
  return {
    width: Math.abs(view.getInt32(18, true)),
    height: Math.abs(view.getInt32(22, true))
  }
}

/** An AVIF file names the size of each of its images in an `ispe` box. */
function readAvifSize(bytes: Uint8Array) {
  const isBox = (at: number, name: string) =>
    [...name].every((letter, i) => bytes[at + i] === letter.charCodeAt(0))
  if (!isBox(4, 'ftypavi')) return
  const view = viewOf(bytes)
  let largest: { width: number; height: number } | undefined
  for (let at = 8; at + 16 <= bytes.length; at++) {
    if (!isBox(at, 'ispe')) continue
    const width = view.getUint32(at + 8)
    const height = view.getUint32(at + 12)
    if (!largest || width * height > largest.width * largest.height)
      largest = { width, height }
  }
  return largest
}
