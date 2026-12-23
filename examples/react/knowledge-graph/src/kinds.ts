// Colors that stay distinguishable from each other, also with color blindness.
// Every kind has an icon or initials too, so color never stands alone.
const COLORS = ['#0077b6', '#007a55', '#b45309', '#c8008c', '#7a28b8']
const OTHER = '#5b6780'

/** Outline icons in a 24 by 24 box. Kinds without an icon show two letters. */
const ICONS: Record<string, string> = {
  Paper: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  Person: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0 -8M5 20c0-4 3-6 7-6s7 2 7 6',
  Topic: 'M4 5v7l8 8 8-8-8-8H5zM8 8h.01',
  Institute: 'M3 9l9-5 9 5zM5 20h14M7 10v7M12 10v7M17 10v7',
  Dataset:
    'M5 6a7 3 0 1 0 14 0a7 3 0 1 0 -14 0M5 6v12c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3 3 7 3s7-1.3 7-3'
}

export interface KindStyle {
  color: string
  icon?: string
  initials: string
}

const styles = new Map<string, KindStyle>()

/** A kind keeps its color for the whole session, whatever is filtered. */
export function kindStyle(kind: string): KindStyle {
  let style = styles.get(kind)
  if (!style) {
    const icon = ICONS[kind]
    style = {
      color: COLORS[styles.size] ?? OTHER,
      initials: kind.slice(0, 2),
      ...(icon ? { icon } : {})
    }
    styles.set(kind, style)
  }
  return style
}
