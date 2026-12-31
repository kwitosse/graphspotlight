/** Fills an element of the menu. A returned function runs when it goes away. */
export type GraphMenuRender = (element: HTMLElement) => void | (() => void)

interface GraphMenuRow {
  readonly label: string
  /**
   * SVG path data on a 24 x 24 grid, such as an icon of `@mdi/js`, or a function
   * that draws into the element it gets.
   */
  readonly icon?: string | GraphMenuRender
  /** A second line, for example why an entry is disabled. */
  readonly description?: string
  readonly disabled?: boolean
}

export interface GraphMenuItem extends GraphMenuRow {
  readonly onSelect: () => void
  /**
   * Keys that run the entry, such as `Delete`, `Mod+D` or `Shift+E`. `Mod` is ⌘
   * on Apple devices and Ctrl elsewhere. They also work while the menu is closed
   * and the graph has the focus. Keys that the graph itself uses stay with it.
   */
  readonly shortcut?: string
  /** Shows a check mark when true. Set it to false for the state without one. */
  readonly checked?: boolean
  /** Marks an action that destroys something, such as deleting a node. */
  readonly danger?: boolean
}

export interface GraphSubmenu extends GraphMenuRow {
  /** The entries of a submenu, or a function that loads them when it opens. */
  readonly items:
    | readonly GraphMenuEntry[]
    | (() => readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>)
}

/** `separator` draws a line. Empty entries are left out. */
export type GraphMenuEntry =
  GraphMenuItem | GraphSubmenu | 'separator' | false | null | undefined

export type GraphMenuRowEntry = GraphMenuItem | GraphSubmenu

/** An entry with entries of its own opens them, whatever else it has. */
export const isSubmenu = (item: GraphMenuRowEntry): item is GraphSubmenu =>
  (item as Partial<GraphSubmenu>).items !== undefined

export type GraphMenuEntries =
  readonly GraphMenuEntry[] | Promise<readonly GraphMenuEntry[]>

export const isLater = (
  entries: GraphMenuEntries
): entries is Promise<readonly GraphMenuEntry[]> =>
  typeof (entries as Promise<unknown>).then === 'function'

/** Without empty entries, and without lines that separate nothing. */
export function cleanEntries(
  entries: readonly GraphMenuEntry[]
): readonly (GraphMenuRowEntry | 'separator')[] {
  const clean: (GraphMenuRowEntry | 'separator')[] = []
  for (const entry of entries)
    if (entry && (entry !== 'separator' || typeof clean.at(-1) === 'object'))
      clean.push(entry)
  if (clean.at(-1) === 'separator') clean.pop()
  return clean
}

/**
 * Changes every entry, also in submenus and in entries that load later. The
 * bindings use it for their own icons and for the zone of Angular.
 *
 * @internal
 */
export function mapMenuEntries<Entry>(
  entries: readonly Entry[],
  change: (item: Exclude<Entry, string | false | null | undefined>) => unknown
): readonly GraphMenuEntry[]
export function mapMenuEntries<Entry>(
  entries: readonly Entry[] | Promise<readonly Entry[]>,
  change: (item: Exclude<Entry, string | false | null | undefined>) => unknown
): GraphMenuEntries
export function mapMenuEntries<Entry>(
  entries: readonly Entry[] | Promise<readonly Entry[]>,
  change: (item: Exclude<Entry, string | false | null | undefined>) => unknown
): GraphMenuEntries {
  type Loose = Exclude<Entry, string | false | null | undefined>
  const mapAll = (list: readonly Entry[]): readonly GraphMenuEntry[] =>
    list.map((entry) => {
      if (typeof entry !== 'object' || entry === null)
        return entry as GraphMenuEntry
      const item = change(entry as Loose) as GraphMenuRowEntry
      if (!isSubmenu(item)) return item
      const { items } = item
      const next =
        typeof items === 'function'
          ? () => mapMenuEntries(items() as Entry[] | Promise<Entry[]>, change)
          : mapAll(items as readonly unknown[] as readonly Entry[])
      return { ...item, items: next }
    })
  return typeof (entries as Promise<unknown>).then === 'function'
    ? (entries as Promise<readonly Entry[]>).then(mapAll)
    : mapAll(entries as readonly Entry[])
}

/**
 * Gives pictures without a size of their own the size of their place. Safari
 * draws them with a width of 0 otherwise. Sizes from CSS still win.
 *
 * @internal
 */
export function fitIcon(place: HTMLElement): void {
  for (const picture of Array.from(place.querySelectorAll('svg')))
    if (!picture.hasAttribute('width') && !picture.hasAttribute('height')) {
      picture.setAttribute('width', '18')
      picture.setAttribute('height', '18')
    }
}

/**
 * Whether a binding has drawn nothing for this target.
 *
 * @internal
 */
export const isEmptyElement = (element: HTMLElement): boolean =>
  element.childElementCount === 0 && !element.textContent!.trim()

/** The entry that a key press runs. Entries that load later have no say. */
export function findShortcut(
  entries: readonly GraphMenuEntry[],
  matches: (shortcut: string) => boolean
): GraphMenuItem | undefined {
  for (const entry of entries) {
    if (!entry || entry === 'separator' || entry.disabled) continue
    if (isSubmenu(entry)) {
      const found =
        typeof entry.items !== 'function' && findShortcut(entry.items, matches)
      if (found) return found
    } else if (entry.shortcut && matches(entry.shortcut)) return entry
  }
  return undefined
}
