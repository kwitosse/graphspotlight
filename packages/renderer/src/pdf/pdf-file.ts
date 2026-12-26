const encoder = new TextEncoder()
type Bytes = Uint8Array<ArrayBuffer>

/** Fixed notation without an exponent, which PDF does not know. */
export function pdfNumber(value: number, decimals = 3): string {
  const text = value.toFixed(decimals)
  const short = text.includes('.') ? text.replace(/\.?0+$/, '') : text
  return short === '-0' ? '0' : short
}

/** UTF-16BE with a byte order mark, as a hexadecimal string. */
export const pdfTextString = (text: string) => `<FEFF${utf16Hex(text)}>`

export function utf16Hex(text: string): string {
  let hex = ''
  for (let index = 0; index < text.length; index++)
    hex += hex4(text.charCodeAt(index))
  return hex
}

export const hex4 = (value: number) =>
  value.toString(16).toUpperCase().padStart(4, '0')

async function deflate(bytes: Bytes): Promise<Bytes> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Collects numbered objects and writes them with their cross-reference table. */
export class PdfFile {
  private readonly objects: (readonly (string | Bytes)[] | undefined)[] = []

  /** Reserves a number, for objects that refer to each other. */
  reserve(): number {
    return this.objects.push(undefined)
  }

  set(id: number, body: string): void {
    this.objects[id - 1] = [body]
  }

  add(body: string): number {
    const id = this.reserve()
    this.set(id, body)
    return id
  }

  async stream(
    dictionary: string,
    data: string | Bytes,
    id = this.reserve()
  ): Promise<number> {
    let bytes = typeof data === 'string' ? encoder.encode(data) : data
    let filter = ''
    // Small streams grow when they are compressed.
    if (!dictionary.includes('/Filter') && bytes.length > 200) {
      bytes = await deflate(bytes)
      filter = '/Filter/FlateDecode'
    }
    this.objects[id - 1] = [
      `<<${dictionary}${filter}/Length ${bytes.length}>>\nstream\n`,
      bytes,
      '\nendstream'
    ]
    return id
  }

  toBlob(root: number, info: number): Blob {
    const parts: Bytes[] = []
    const offsets: number[] = []
    let length = 0
    const write = (part: string | Bytes) => {
      const bytes = typeof part === 'string' ? encoder.encode(part) : part
      parts.push(bytes)
      length += bytes.length
    }
    // The comment with high bytes marks the file as binary for old tools.
    write('%PDF-1.7\n')
    write(new Uint8Array([37, 226, 227, 207, 211, 10]))
    this.objects.forEach((body, index) => {
      if (!body) throw new Error(`PDF object ${index + 1} was never written.`)
      offsets.push(length)
      write(`${index + 1} 0 obj\n`)
      body.forEach(write)
      write('\nendobj\n')
    })
    const start = length
    const size = offsets.length + 1
    write(
      `xref\n0 ${size}\n0000000000 65535 f \n` +
        offsets
          .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
          .join('') +
        `trailer\n<</Size ${size}/Root ${root} 0 R/Info ${info} 0 R>>\n` +
        `startxref\n${start}\n%%EOF\n`
    )
    return new Blob(parts, { type: 'application/pdf' })
  }
}
