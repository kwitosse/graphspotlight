/** Keys of a shortcut, such as `Delete`, `Mod+D` or `Shift+E`. */
interface Shortcut {
  readonly key: string
  readonly alt: boolean
  readonly ctrl: boolean
  readonly meta: boolean
  readonly shift: boolean
}

export const isApple = (window: Window): boolean =>
  /^(Mac|iP)/.test(window.navigator.platform)

function parse(shortcut: string, apple: boolean): Shortcut {
  // The last part can be a plus itself, as in `Mod++`.
  const parts = shortcut.split(/\+(?=.)/).map((part) => part.trim())
  const key = parts.pop()!
  const has = (name: string) =>
    parts.some((part) => part.toLowerCase() === name)
  const mod = has('mod')
  return {
    key: key.toLowerCase() === 'space' ? ' ' : key,
    alt: has('alt'),
    ctrl: has('ctrl') || (mod && !apple),
    meta: has('meta') || (mod && apple),
    shift: has('shift')
  }
}

export function matchesShortcut(
  event: KeyboardEvent,
  shortcut: string,
  apple: boolean
): boolean {
  const { key, alt, ctrl, meta, shift } = parse(shortcut, apple)
  if (event.altKey !== alt || event.ctrlKey !== ctrl || event.metaKey !== meta)
    return false
  // Characters such as `?` need Shift on some keyboards and not on others.
  const isSign = key.length === 1 && key.toLowerCase() === key.toUpperCase()
  if (!isSign && event.shiftKey !== shift) return false
  return event.key.toLowerCase() === key.toLowerCase()
}

const APPLE_SIGNS: Readonly<Record<string, string>> = {
  Delete: '⌦',
  Backspace: '⌫',
  Enter: '↩',
  Escape: 'esc'
}

/** The text that people know from the menus of their system. */
export function shortcutText(shortcut: string, apple: boolean): string {
  const { key, alt, ctrl, meta, shift } = parse(shortcut, apple)
  const name =
    key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key
  if (apple)
    return `${ctrl ? '⌃' : ''}${alt ? '⌥' : ''}${shift ? '⇧' : ''}${meta ? '⌘' : ''}${APPLE_SIGNS[name] ?? name}`
  return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', meta && 'Meta', name]
    .filter(Boolean)
    .join('+')
}

/** The form that `aria-keyshortcuts` asks for. */
export function ariaShortcut(shortcut: string, apple: boolean): string {
  const { key, alt, ctrl, meta, shift } = parse(shortcut, apple)
  const name = key === ' ' ? 'Space' : key === '+' ? 'Plus' : key
  return [
    ctrl && 'Control',
    alt && 'Alt',
    shift && 'Shift',
    meta && 'Meta',
    name
  ]
    .filter(Boolean)
    .join('+')
}
