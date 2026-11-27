export type Appearance = 'system' | 'light' | 'dark'
export type ColorMode = 'light' | 'dark'
export const appearanceKey = 'graphora:appearance:v1'

export function parseAppearance(value: unknown): Appearance {
  return value === 'light' || value === 'dark' ? value : 'system'
}

/** Owns shell appearance only. Callers can repaint a live graph in report. */
export function mountAppearance(
  root: HTMLElement,
  select: HTMLSelectElement,
  media: MediaQueryList,
  storage: () => Pick<Storage, 'getItem' | 'setItem'>,
  report: (mode: ColorMode) => void = () => {}
): () => void {
  let preference = parseAppearance(root.dataset.appearancePreference)

  function apply(): void {
    const mode =
      preference === 'system' ? (media.matches ? 'dark' : 'light') : preference
    root.dataset.appearancePreference = preference
    root.dataset.graphoraTheme = mode
    root.classList?.toggle('dark', mode === 'dark')
    root.style.colorScheme = mode
    select.value = preference
    report(mode)
  }

  function change(): void {
    preference = parseAppearance(select.value)
    try {
      storage().setItem(appearanceKey, preference)
    } catch {
      // The current page can still apply a choice when storage is denied.
    }
    apply()
  }

  function systemChange(): void {
    if (preference === 'system') apply()
  }

  function restore(): void {
    try {
      const stored = storage().getItem(appearanceKey)
      if (stored === null) return
      preference = parseAppearance(stored)
      apply()
    } catch {
      // Keep the page's in-memory preference.
    }
  }

  function storageChange(event: StorageEvent): void {
    if (event.key === appearanceKey) restore()
  }

  function pageshow(event: PageTransitionEvent): void {
    if (event.persisted) restore()
  }

  apply()
  const window = root.ownerDocument?.defaultView
  select.addEventListener('change', change)
  media.addEventListener('change', systemChange)
  window?.addEventListener('storage', storageChange)
  window?.addEventListener('pageshow', pageshow)
  return () => {
    select.removeEventListener('change', change)
    media.removeEventListener('change', systemChange)
    window?.removeEventListener('storage', storageChange)
    window?.removeEventListener('pageshow', pageshow)
  }
}

/** Root color mode as set by the appearance head script or a page control. */
export function colorMode(root: HTMLElement): ColorMode {
  return root.dataset.graphoraTheme === 'dark' ? 'dark' : 'light'
}

/** Sets the page's color mode without storing it as the site preference. */
export function applyColorMode(root: HTMLElement, mode: ColorMode): void {
  root.dataset.graphoraTheme = mode
  root.classList.toggle('dark', mode === 'dark')
  root.style.colorScheme = mode
}

/**
 * Reports root color-mode changes, such as a site preference or system change
 * applied by the following head script. Example pages repaint their graph here.
 */
export function watchColorMode(
  root: HTMLElement,
  report: (mode: ColorMode) => void
): () => void {
  let current = colorMode(root)
  const observer = new MutationObserver(() => {
    const next = colorMode(root)
    if (next === current) return
    current = next
    report(next)
  })
  observer.observe(root, { attributeFilter: ['data-graphora-theme'] })
  return () => observer.disconnect()
}
