import type { ResolvedTheme } from '@graphspotlight/renderer'

import { create, rowHeight } from './graph-items.js'

/** A field that a menu offers. */
interface Field {
  readonly id?: string
  readonly label: string
}

export const fieldId = (field: Field): string => field.id ?? field.label

/** A name with a menu of fields next to it. The first entry stands for none. */
export function createMenuRow(
  document: Document,
  choose: (id: string | null) => void
) {
  const row = create(document, 'label')
  const name = create(document, 'span', 'flex:none;min-width:40px;')
  const menu = create(document, 'select')
  row.append(name, menu)
  menu.addEventListener('change', () => choose(menu.value || null))
  let offered = ''
  return {
    row,
    name,
    menu,
    fill(none: string, fields: readonly Field[], id: string | null) {
      const entries = [
        ['', none] as const,
        ...fields.map((field) => [fieldId(field), field.label] as const)
      ]
      const next = JSON.stringify(entries)
      // New entries would close a menu that is open.
      if (offered !== next) {
        offered = next
        menu.replaceChildren(
          ...entries.map(([value, text]) => {
            const entry = create(document, 'option', '', text)
            entry.value = value
            return entry
          })
        )
      }
      menu.value = fields.some((field) => fieldId(field) === id) ? id! : ''
    },
    paint(theme: ResolvedTheme) {
      const height = rowHeight()
      const { display } = row.style
      row.style.cssText = `display:${display};align-items:center;gap:8px;padding:2px 4px;font-weight:600;`
      menu.style.cssText = `flex:1;min-width:0;height:${height - 2}px;box-sizing:border-box;margin:0;padding:0 4px;border:1px solid ${theme.edge.stroke};border-radius:4px;background:${theme.backgroundColor};color:inherit;font:inherit;font-weight:400;font-size:${height > 40 ? 16 : 13}px;cursor:pointer;`
    }
  }
}
