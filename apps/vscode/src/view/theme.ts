import { useSyncExternalStore } from 'react'

const isDark = () => {
  const { classList } = document.body
  return (
    classList.contains('vscode-dark') ||
    (classList.contains('vscode-high-contrast') &&
      !classList.contains('vscode-high-contrast-light'))
  )
}
/** The editor background as `#rrggbb`, which the graph can draw with. */
function background(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--vscode-editor-background')
    .trim()
  return /^#[\da-f]{6}/i.test(value)
    ? value.slice(0, 7)
    : isDark()
      ? '#1f1f1f'
      : '#ffffff'
}
const read = () => `${isDark() ? 'dark' : 'light'} ${background()}`

/** VS Code changes the classes and variables when the theme changes. */
function watch(changed: () => void) {
  const observer = new MutationObserver(changed)
  observer.observe(document.body, { attributeFilter: ['class'] })
  observer.observe(document.documentElement, { attributeFilter: ['style'] })
  return () => observer.disconnect()
}

export function useTheme() {
  const [mode, color] = useSyncExternalStore(watch, read).split(' ')
  return { dark: mode === 'dark', background: color! }
}
