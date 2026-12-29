/**
 * Reads TrueType, OpenType and WOFF fonts and keeps only the outlines of the
 * glyphs that a document uses. Glyph numbers stay the same.
 */
type Bytes = Uint8Array<ArrayBuffer>

interface FontTables {
  readonly [tag: string]: Bytes | undefined
}

const view = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const tagAt = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(...bytes.subarray(at, at + 4))

async function inflate(bytes: Bytes): Promise<Bytes> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function readTables(bytes: Bytes): Promise<FontTables> {
  const data = view(bytes)
  const tables: Record<string, Bytes> = {}
  let start = 0
  let signature = tagAt(bytes, 0)
  if (signature === 'wOF2')
    throw new TypeError(
      'Fonts cannot be WOFF2. Pass the TTF, OTF or WOFF file of the font.'
    )
  if (signature === 'wOFF') {
    for (let index = 0; index < data.getUint16(12); index++) {
      const entry = 44 + index * 20
      const offset = data.getUint32(entry + 4),
        packed = data.getUint32(entry + 8),
        length = data.getUint32(entry + 12)
      const table = bytes.subarray(offset, offset + packed)
      tables[tagAt(bytes, entry)] =
        packed < length ? await inflate(table) : table
    }
    return tables
  }
  if (signature === 'ttcf') {
    start = data.getUint32(12)
    signature = tagAt(bytes, start)
  }
  if (!['\0\u0001\0\0', 'true', 'OTTO'].includes(signature))
    throw new TypeError('A font is not a TTF, OTF or WOFF file.')
  for (let index = 0; index < data.getUint16(start + 4); index++) {
    const entry = start + 12 + index * 16
    const offset = data.getUint32(entry + 8)
    tables[tagAt(bytes, entry)] = bytes.subarray(
      offset,
      offset + data.getUint32(entry + 12)
    )
  }
  return tables
}

/** Returns a lookup from code point to glyph number, 0 when missing. */
function readCharacterMap(bytes: Uint8Array): (code: number) => number {
  const data = view(bytes)
  let best = -1,
    bestFormat = 0
  for (let index = 0; index < data.getUint16(2); index++) {
    const platform = data.getUint16(4 + index * 8),
      encoding = data.getUint16(6 + index * 8),
      offset = data.getUint32(8 + index * 8)
    if (platform !== 0 && !(platform === 3 && [1, 10].includes(encoding)))
      continue
    const format = data.getUint16(offset)
    if ((format === 4 || format === 12) && format > bestFormat) {
      best = offset
      bestFormat = format
    }
  }
  if (best < 0) throw new TypeError('A font has no Unicode table.')
  if (bestFormat === 12) {
    const count = data.getUint32(best + 12)
    return (code) => {
      let low = 0,
        high = count - 1
      while (low <= high) {
        const middle = (low + high) >> 1,
          at = best + 16 + middle * 12
        if (code < data.getUint32(at)) high = middle - 1
        else if (code > data.getUint32(at + 4)) low = middle + 1
        else return data.getUint32(at + 8) + code - data.getUint32(at)
      }
      return 0
    }
  }
  const doubled = data.getUint16(best + 6)
  const ends = best + 14,
    starts = ends + doubled + 2,
    deltas = starts + doubled,
    ranges = deltas + doubled
  return (code) => {
    if (code > 0xffff) return 0
    for (let at = 0; at < doubled; at += 2) {
      if (data.getUint16(ends + at) < code) continue
      const first = data.getUint16(starts + at)
      if (first > code) return 0
      const delta = data.getUint16(deltas + at),
        range = data.getUint16(ranges + at)
      if (range === 0) return (code + delta) & 0xffff
      const glyph = data.getUint16(ranges + at + range + (code - first) * 2)
      return glyph && (glyph + delta) & 0xffff
    }
    return 0
  }
}

function readFamily(bytes: Uint8Array | undefined): string {
  if (!bytes) return ''
  const data = view(bytes)
  const strings = data.getUint16(4)
  let family = ''
  for (let index = 0; index < data.getUint16(2); index++) {
    const at = 6 + index * 12
    const platform = data.getUint16(at),
      name = data.getUint16(at + 6)
    if ((name !== 1 && name !== 16) || (platform !== 3 && platform !== 0))
      continue
    const start = strings + data.getUint16(at + 10)
    let text = ''
    for (let i = 0; i < data.getUint16(at + 8); i += 2)
      text += String.fromCharCode(data.getUint16(start + i))
    // 16 is the family without the weight, such as Inter for Inter SemiBold.
    if (name === 16) return text
    family ||= text
  }
  return family
}

export interface FontProgram {
  readonly bytes: Bytes
  /** How the font descriptor names this kind of program. */
  readonly entry: 'FontFile2' | 'FontFile3'
}

export class FontFile {
  readonly family: string
  readonly weight: number
  readonly unitsPerEm: number
  readonly ascent: number
  readonly descent: number
  /** From the middle of the em box down to the baseline, in thousandths. */
  readonly middle: number
  readonly box: readonly number[]
  readonly glyphOf: (code: number) => number
  /** CFF fonts can number the characters of a PDF differently from glyphs. */
  readonly characterIds: readonly number[] | null
  private readonly metrics: number

  private constructor(private readonly tables: FontTables) {
    const { head, hhea, hmtx, maxp, cmap } = tables
    if (!head || !hhea || !hmtx || !maxp || !cmap)
      throw new TypeError('A font misses a required table.')
    if (!tables['CFF '] && !(tables.glyf && tables.loca))
      throw new TypeError(
        'A font has no TrueType or CFF outlines. Variable OTF and bitmap fonts do not work.'
      )
    const headData = view(head)
    this.unitsPerEm = headData.getUint16(18)
    this.box = [36, 38, 40, 42].map((at) => this.scale(headData.getInt16(at)))
    this.ascent = this.scale(view(hhea).getInt16(4))
    this.descent = this.scale(view(hhea).getInt16(6))
    this.middle = this.emAscent() - 500
    this.metrics = view(hhea).getUint16(34)
    this.family = readFamily(tables.name)
    this.weight = tables['OS/2'] ? view(tables['OS/2']).getUint16(4) : 400
    this.glyphOf = readCharacterMap(cmap)
    this.characterIds = tables['CFF ']
      ? readCffCharacterIds(tables['CFF '])
      : null
  }

  static async read(source: ArrayBuffer | Uint8Array): Promise<FontFile> {
    // A copy, so that the app may reuse its buffer while the export runs.
    const bytes = new Uint8Array(source)
    if (bytes.length < 12)
      throw new TypeError('A font is not a TTF, OTF or WOFF file.')
    return new FontFile(await readTables(bytes))
  }

  private scale(value: number): number {
    return Math.round((value * 1000) / this.unitsPerEm)
  }

  /** The part of the em box above the baseline, as browsers divide it. */
  private emAscent(): number {
    const os2 = this.tables['OS/2']
    const [up, down] =
      os2 && os2.length >= 72
        ? [view(os2).getInt16(68), -view(os2).getInt16(70)]
        : [this.ascent, -this.descent]
    return up > 0 && up + down > 0 ? (1000 * up) / (up + down) : 800
  }

  /** Advance width in thousandths of the font size. */
  widthOf(glyph: number): number {
    const at = 4 * Math.min(glyph, this.metrics - 1)
    return (view(this.tables.hmtx!).getUint16(at) * 1000) / this.unitsPerEm
  }

  subset(glyphs: Iterable<number>): FontProgram {
    const used = new Set([0, ...glyphs])
    const cff = this.tables['CFF ']
    return cff
      ? { bytes: subsetCff(cff, used), entry: 'FontFile3' }
      : { bytes: this.subsetTrueType(used), entry: 'FontFile2' }
  }

  private subsetTrueType(used: Set<number>): Bytes {
    const glyf = this.tables.glyf!,
      loca = view(this.tables.loca!),
      glyphData = view(glyf)
    const count = view(this.tables.maxp!).getUint16(4)
    const long = view(this.tables.head!).getInt16(50) === 1
    const offsetOf = (glyph: number) =>
      long ? loca.getUint32(glyph * 4) : loca.getUint16(glyph * 2) * 2

    // A glyph such as "é" can point to the glyphs of its parts. The set grows
    // while the loop runs, so parts of parts are included.
    for (const glyph of used) {
      const start = offsetOf(glyph)
      if (offsetOf(glyph + 1) <= start || glyphData.getInt16(start) >= 0)
        continue
      let at = start + 10,
        flags: number
      do {
        flags = glyphData.getUint16(at)
        used.add(glyphData.getUint16(at + 2))
        at += 4 + (flags & 1 ? 4 : 2)
        if (flags & 8) at += 2
        else if (flags & 64) at += 4
        else if (flags & 128) at += 8
      } while (flags & 32)
    }

    const newLoca = new Uint8Array((count + 1) * 4),
      locaData = view(newLoca)
    const outlines: Bytes[] = []
    let length = 0
    for (let glyph = 0; glyph < count; glyph++) {
      locaData.setUint32(glyph * 4, length)
      if (!used.has(glyph)) continue
      const outline = glyf.slice(offsetOf(glyph), offsetOf(glyph + 1))
      outlines.push(outline)
      length += (outline.length + 3) & ~3
    }
    locaData.setUint32(count * 4, length)
    const newGlyf = new Uint8Array(length)
    let position = 0
    for (const outline of outlines) {
      newGlyf.set(outline, position)
      position += (outline.length + 3) & ~3
    }

    const head = this.tables.head!.slice()
    view(head).setUint32(8, 0)
    view(head).setInt16(50, 1)
    const hmtx = this.tables.hmtx!.slice()
    for (let glyph = 0; glyph < this.metrics - 1; glyph++)
      if (!used.has(glyph)) hmtx.fill(0, glyph * 4, glyph * 4 + 4)
    const { hhea, maxp, 'cvt ': cvt, fpgm, prep } = this.tables
    return writeTables({
      'cvt ': cvt,
      fpgm,
      glyf: newGlyf,
      head,
      hhea,
      hmtx,
      loca: newLoca,
      maxp,
      prep
    })
  }
}

function checksum(bytes: Uint8Array): number {
  let sum = 0
  for (let index = 0; index < bytes.length; index++)
    sum = (sum + bytes[index] * 2 ** (24 - 8 * (index % 4))) % 2 ** 32
  return sum
}

function writeTables(tables: FontTables): Bytes {
  const entries = Object.entries(tables).filter(
    (entry): entry is [string, Bytes] => entry[1] !== undefined
  )
  const count = entries.length
  let position = 12 + count * 16
  const result = new Uint8Array(
      entries.reduce(
        (sum, [, table]) => sum + ((table.length + 3) & ~3),
        position
      )
    ),
    data = view(result)
  const power = Math.floor(Math.log2(count))
  data.setUint32(0, 0x10000)
  data.setUint16(4, count)
  data.setUint16(6, 2 ** power * 16)
  data.setUint16(8, power)
  data.setUint16(10, (count - 2 ** power) * 16)
  let headAt = 0
  entries.forEach(([tag, table], index) => {
    const at = 12 + index * 16
    for (let i = 0; i < 4; i++) result[at + i] = tag.charCodeAt(i)
    data.setUint32(at + 4, checksum(table))
    data.setUint32(at + 8, position)
    data.setUint32(at + 12, table.length)
    result.set(table, position)
    if (tag === 'head') headAt = position
    position += (table.length + 3) & ~3
  })
  data.setUint32(
    headAt + 8,
    (0xb1b0afba - checksum(result) + 2 ** 32) % 2 ** 32
  )
  return result
}

interface CffIndex {
  readonly count: number
  /** Byte positions of the entries in the table, one more than there are entries. */
  readonly offsets: readonly number[]
  readonly offsetSize: number
  readonly end: number
}

function readCffIndex(bytes: Uint8Array, at: number): CffIndex {
  const count = view(bytes).getUint16(at)
  if (count === 0) return { count, offsets: [], offsetSize: 1, end: at + 2 }
  const offsetSize = bytes[at + 2]
  const base = at + 3 + (count + 1) * offsetSize - 1
  const offsets: number[] = []
  for (let index = 0; index <= count; index++) {
    let offset = 0
    for (let i = 0; i < offsetSize; i++)
      offset = offset * 256 + bytes[at + 3 + index * offsetSize + i]
    offsets.push(base + offset)
  }
  return { count, offsets, offsetSize, end: offsets[count] }
}

/** The top dictionary as operator to operands. Two-byte operators add 1200. */
function readCffTop(bytes: Uint8Array): ReadonlyMap<number, readonly number[]> {
  const names = readCffIndex(bytes, bytes[2])
  const { offsets } = readCffIndex(bytes, names.end)
  const data = view(bytes)
  const result = new Map<number, readonly number[]>()
  let operands: number[] = []
  let at = offsets[0]
  while (at < offsets[1]) {
    const byte = bytes[at++]
    if (byte <= 21) {
      result.set(byte === 12 ? 1200 + bytes[at++] : byte, operands)
      operands = []
    } else if (byte === 28) {
      operands.push(data.getInt16(at))
      at += 2
    } else if (byte === 29) {
      operands.push(data.getInt32(at))
      at += 4
    } else if (byte === 30) {
      // A decimal number ends with the half byte 0xf. No offset uses it.
      while ((bytes[at] & 15) !== 15 && bytes[at] >> 4 !== 15) at++
      at++
      operands.push(0)
    } else if (byte <= 246) operands.push(byte - 139)
    else if (byte <= 250) operands.push((byte - 247) * 256 + bytes[at++] + 108)
    else operands.push(-(byte - 251) * 256 - bytes[at++] - 108)
  }
  return result
}

const CFF_CHARSET = 15
const CFF_CHAR_STRINGS = 17
const CFF_CID_KEYED = 1230

function readCffCharacterIds(bytes: Uint8Array): readonly number[] | null {
  const top = readCffTop(bytes)
  if (!top.has(CFF_CID_KEYED)) return null
  const data = view(bytes)
  const { count } = readCffIndex(bytes, top.get(CFF_CHAR_STRINGS)![0])
  let at = top.get(CFF_CHARSET)?.[0] ?? 0
  // 0 to 2 are built-in tables, which only fonts with glyph names use.
  if (at <= 2) return null
  const ids = [0]
  const format = bytes[at++]
  while (ids.length < count) {
    const first = data.getUint16(at)
    at += 2
    let more = 0
    if (format === 1) more = bytes[at++]
    else if (format === 2) {
      more = data.getUint16(at)
      at += 2
    }
    for (let i = 0; i <= more && ids.length < count; i++) ids.push(first + i)
  }
  return ids
}

/**
 * Empties the outlines of unused glyphs in place. The table keeps its length,
 * so every offset in it stays valid. The rest is zeros, which compress away.
 */
function subsetCff(source: Bytes, used: ReadonlySet<number>): Bytes {
  const bytes = source.slice()
  const start = readCffTop(source).get(CFF_CHAR_STRINGS)![0]
  const { count, offsets, offsetSize, end } = readCffIndex(source, start)
  const base = start + 3 + (count + 1) * offsetSize - 1
  bytes.fill(0, base + 1, end)
  let position = base + 1
  for (let glyph = 0; glyph <= count; glyph++) {
    let offset = position - base
    for (let i = offsetSize - 1; i >= 0; i--) {
      bytes[start + 3 + glyph * offsetSize + i] = offset & 255
      offset = Math.floor(offset / 256)
    }
    if (glyph === count) break
    if (used.has(glyph)) {
      const outline = source.subarray(offsets[glyph], offsets[glyph + 1])
      bytes.set(outline, position)
      position += outline.length
    } else if (offsets[glyph + 1] > offsets[glyph]) {
      // The operator "endchar" alone is an empty glyph.
      bytes[position++] = 14
    }
  }
  return bytes
}
