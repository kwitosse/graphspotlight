const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  plusmn: '±',
  times: '×',
  middot: '·',
  bull: '•',
  hellip: '…',
  ndash: '–',
  mdash: '—',
  euro: '€',
  larr: '←',
  uarr: '↑',
  rarr: '→',
  darr: '↓',
  harr: '↔',
  le: '≤',
  ge: '≥',
  ne: '≠',
  infin: '∞',
  hearts: '♥',
  check: '✓'
}

/** Decodes `&amp;`, `&#9829;` and `&#x2665;`. Unknown names stay as they are. */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi,
    (whole: string, decimal?: string, hex?: string, name?: string) => {
      if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name]! : whole
      const code = decimal ? Number(decimal) : parseInt(hex!, 16)
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000)
        ? String.fromCodePoint(code)
        : whole
    }
  )
}

/** The words of an HTML label, with its line breaks. */
export function stripTags(html: string): string {
  return tidy(
    html
      .replace(/<!--[^]*?-->/g, '')
      .replace(/<br\b[^<>]*>|<\/(?:tr|p|div|li)\s*>/gi, '\n')
      .replace(/<\/t[dh]\s*>/gi, ' ')
      .replace(/<\/?[a-z][^<>]*>/gi, '')
  )
}

export function tidy(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/** Only addresses that are safe in a link. Diagrams can come from anyone. */
export function safeLink(address: string): string | undefined {
  const link = address.trim()
  // Browsers ignore control characters in front of and inside a scheme.
  // eslint-disable-next-line no-control-regex
  if (!link || /[\u0000-\u001f]/.test(link)) return undefined
  const scheme = /^([a-z][a-z\d+.-]*):/i.exec(link)?.[1]?.toLowerCase()
  return scheme === undefined || ['http', 'https', 'mailto'].includes(scheme)
    ? link
    : undefined
}
