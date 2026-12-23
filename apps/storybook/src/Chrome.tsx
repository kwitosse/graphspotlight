import siteLinks from '../../../examples/shared/site-links.json'
import { useEffect, useState, type ReactNode } from 'react'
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

  const navigation = (
    <nav className="catalog-nav" aria-label="Primary">
      <div className="site-rail">
        <div className="site-links">
          {siteLinks.map(({ label, path }) => (
            <a
              key={path}
              href={'../' + path}
              target="_top"
              aria-current={label === 'Storybook' ? 'location' : undefined}
            >
              {label === 'Home' && (
                <img src="./brand/mark.svg" alt="" width="22" height="22" />
              )}
              {label}
            </a>
          ))}
        </div>
        <span className="site-swipe" aria-hidden="true">
          ↔︎
        </span>
      </div>
      <label>
        <span>Appearance</span>{' '}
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
