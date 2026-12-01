import { useEffect, useState, type ReactNode } from 'react'

type Appearance = 'system' | 'light' | 'dark'
const appearanceKey = 'graphspotlight:storybook:appearance'

function initialAppearance(): Appearance {
  try {
    const value = localStorage.getItem(appearanceKey)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Browser privacy settings can disable storage.
  }
  return 'system'
}

export function Chrome({ children }: { children: ReactNode }) {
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
    } catch {
      // The selected appearance still works for this mounted story.
    }
    return () => media.removeEventListener('change', update)
  }, [appearance])

  return (
    <main className="catalog-shell">
      <nav className="catalog-nav" aria-label="GraphSpotlight">
        <a href="./?path=/story/start--find-a-feature" target="_top">
          GraphSpotlight Storybook
        </a>
        <a href="../gallery/#examples" target="_top">
          Gallery
        </a>
        <a href="../docs/" target="_top">
          Docs
        </a>
        <label>
          Appearance{' '}
          <select
            value={appearance}
            onChange={(event) =>
              setAppearance(event.target.value as Appearance)
            }
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </nav>
      {children}
    </main>
  )
}

export function Source({
  source,
  label = 'Copyable example'
}: {
  source: string
  label?: string
}) {
  const [message, setMessage] = useState('')
  return (
    <details>
      <summary>{label}</summary>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(source)
            setMessage('Copied.')
          } catch {
            setMessage('Select the code below to copy it.')
          }
        }}
      >
        Copy code
      </button>
      <span role="status"> {message}</span>
      <pre tabIndex={0}>
        <code>{source}</code>
      </pre>
    </details>
  )
}
