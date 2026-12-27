/** Reads the closed SVG subset that this package writes. Not a general parser. */
export interface SvgElement {
  readonly name: string
  readonly attributes: Readonly<Record<string, string>>
  readonly children: SvgElement[]
  text: string
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
}
const unescapeXml = (value: string) =>
  value.includes('&')
    ? value.replace(
        /&(amp|lt|gt|quot|apos);/g,
        (_, name: string) => ENTITIES[name]
      )
    : value

export function parseSvg(svg: string): SvgElement {
  const root: SvgElement = {
    name: '#root',
    attributes: {},
    children: [],
    text: ''
  }
  const open = [root]
  let position = 0
  while (position < svg.length) {
    const start = svg.indexOf('<', position)
    if (start < 0) break
    const parent = open[open.length - 1]
    if (start > position) parent.text += unescapeXml(svg.slice(position, start))
    // Attribute values never hold a raw ">", because the writer escapes it.
    const end = svg.indexOf('>', start)
    if (end < 0) throw new Error('The SVG of the graph is incomplete.')
    position = end + 1
    if (svg[start + 1] === '/') {
      open.pop()
      continue
    }
    const empty = svg[end - 1] === '/'
    const tag = svg.slice(start + 1, empty ? end - 1 : end)
    const space = tag.indexOf(' ')
    const attributes: Record<string, string> = {}
    if (space > 0) {
      let at = space + 1
      while (at < tag.length) {
        const equals = tag.indexOf('="', at)
        if (equals < 0) break
        const close = tag.indexOf('"', equals + 2)
        attributes[tag.slice(at, equals).trim()] = unescapeXml(
          tag.slice(equals + 2, close)
        )
        at = close + 1
      }
    }
    const element: SvgElement = {
      name: space > 0 ? tag.slice(0, space) : tag,
      attributes,
      children: [],
      text: ''
    }
    parent.children.push(element)
    if (!empty) open.push(element)
  }
  const [document] = root.children
  if (document?.name !== 'svg' || open.length !== 1)
    throw new Error('The renderer did not return an SVG document.')
  return document
}
