import siteLinks from '../../../examples/shared/site-links.json'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  appearanceKey,
  type Appearance
} from '../../../examples/shared/product-appearance'

const storybookAppearanceKey = 'graphspotlight:storybook:appearance'

function initialAppearance(): Appearance {
  try {
    const value =
      localStorage.getItem(appearanceKey) ??
      localStorage.getItem(storybookAppearanceKey)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Browser privacy settings can disable storage.
  }
  return 'system'
}

export function Chrome({
  children,
  compact = true
}: {
  children: ReactNode
  compact?: boolean
}) {
  const [appearance, setAppearance] = useState(initialAppearance)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      document.documentElement.dataset.graphoraTheme =
        appearance === 'system'
          ? media.matches
            ? 'dark'
            : 'light'
          : appearance
    }
    update()
    media.addEventListener('change', update)
    try {
      localStorage.setItem(appearanceKey, appearance)
      localStorage.setItem(storybookAppearanceKey, appearance)
    } catch {
      // The selected appearance still works for this mounted story.
    }
    const sync = (event: StorageEvent) => {
      if (event.key === appearanceKey) setAppearance(initialAppearance())
    }
    window.addEventListener('storage', sync)
    return () => {
      media.removeEventListener('change', update)
      window.removeEventListener('storage', sync)
    }
  }, [appearance])

  // Below the width of the links, they open from a Menu button as on the site.
  const [menuOpen, setMenuOpen] = useState(false)
  const nav = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const close = (event: PointerEvent) => {
      if (!nav.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMenuOpen(false)
      toggle.current?.focus()
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', escape)
    }
  }, [menuOpen])

  const navigation = (
    <nav
      ref={nav}
      className="catalog-nav"
      aria-label="Primary"
      data-menu={menuOpen ? 'open' : 'closed'}
    >
      {/* brand/mark.svg in the text color, for light and dark pages. */}
      <svg
        className="catalog-mark"
        aria-hidden="true"
        width="26"
        height="26"
        viewBox="0 0 64 64"
      >
        <path
          fill="currentColor"
          d="M16 16C28 16 29 4 45 4H62L56 15H47C37 15 36 23 26 23A17 17 0 0 0 16 16ZM28 27H61L55 37H28A17 17 0 0 0 28 27ZM16 48C28 48 29 60 45 60H56L62 49H47C37 49 36 41 26 41A17 17 0 0 1 16 48Z"
        />
        <circle cx="12" cy="32" r="11" fill="var(--product-accent)" />
      </svg>
      <button
        ref={toggle}
        className="catalog-menu"
        type="button"
        aria-expanded={menuOpen}
        aria-controls="catalog-links"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        <span aria-hidden="true" />
        Menu
      </button>
      <div className="catalog-links" id="catalog-links">
        {siteLinks.map(({ label, path }) => (
          <a
            key={path}
            href={path.startsWith('https:') ? path : '../' + path}
            target="_top"
            aria-current={label === 'Storybook' ? 'location' : undefined}
          >
            {label}
          </a>
        ))}
      </div>
      <label className="catalog-appearance" title="Appearance">
        <span>Appearance</span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z" />
        </svg>
        <select
          value={appearance}
          onChange={(event) => setAppearance(event.target.value as Appearance)}
        >
          <option value="system">System</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
    </nav>
  )

  return (
    <main
      className={compact ? 'catalog-shell catalog-compact' : 'catalog-shell'}
    >
      {navigation}
      {children}
    </main>
  )
}

export function Source({
  source,
  label = 'Copyable example',
  children
}: {
  source: string
  label?: string
  children?: ReactNode
}) {
  return (
    <details className="catalog-source">
      <summary>{label}</summary>
      <CopyCode key={source} source={source} />
      <pre tabIndex={0}>
        <code>{source}</code>
      </pre>
      {children}
    </details>
  )
}

export function CopyCode({ source }: { source: string }) {
  const [message, setMessage] = useState('')
  return (
    <div className="copy-code">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(source)
            setMessage('Copied.')
          } catch {
            setMessage('Select the code to copy it manually.')
          }
        }}
      >
        Copy code
      </button>
      <span role="status"> {message}</span>
    </div>
  )
}
