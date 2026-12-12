const legacyKeys = {
  gallery: 'graphora:gallery:appearance:v1',
  explorer: 'graphora:explorer:appearance:v1',
  'csv-import': 'graphora:own-data:appearance:v1',
  docs: 'vitepress-theme-appearance'
}

// Classic head script so persisted appearance is resolved before the first
// paint and remains available if an application bundle is slow or fails.
// `follow` is for pages without their own Appearance control (examples): the
// script keeps the root in step with the shared preference and the system.
export function appearanceHead(surface, { follow = false } = {}) {
  return `(() => {
    const key = 'graphora:appearance:v1'
    const root = document.documentElement
    const media = matchMedia('(prefers-color-scheme: dark)')
    function apply(preference) {
      const dark = preference === 'dark' ||
        (preference === 'system' && media.matches)
      root.dataset.appearancePreference = preference
      const picker = document.getElementById('demo-appearance')
      if (picker) picker.value = preference
      root.dataset.graphoraTheme = dark ? 'dark' : 'light'
      root.classList.toggle('dark', dark)
      root.style.colorScheme = root.dataset.graphoraTheme
    }
    let preference = 'system'
    try {
      const shared = localStorage.getItem(key)
      const stored = shared ?? localStorage.getItem(${JSON.stringify(legacyKeys[surface] ?? 'graphora:appearance:v1')})
      if (stored === 'light' || stored === 'dark') preference = stored
      if (shared === null && ['system', 'light', 'dark'].includes(stored)) {
        localStorage.setItem(key, stored)
      }
    } catch {}
    apply(preference)${follow ? followScript : ''}
  })()`
}

// Re-reads the shared preference; a denied storage keeps the last choice.
const followScript = `
    function sync() {
      let next = root.dataset.appearancePreference
      try {
        const stored = localStorage.getItem(key)
        if (stored === 'system' || stored === 'light' || stored === 'dark') {
          next = stored
        }
      } catch {}
      apply(next === 'light' || next === 'dark' ? next : 'system')
    }
    document.addEventListener('change', (event) => {
      if (event.target.id !== 'demo-appearance') return
      const preference = event.target.value
      try { localStorage.setItem(key, preference) } catch {}
      apply(preference)
    })
    media.addEventListener('change', sync)
    addEventListener('storage', (event) => {
      if (event.key === key || event.key === null) sync()
    })
    addEventListener('pageshow', (event) => {
      if (event.persisted) sync()
    })`

export function productAppearance(surface) {
  return {
    name: 'graphora-product-appearance',
    transformIndexHtml(html) {
      // Examples opt in to dark mode with the follow marker.
      if (html.includes('<!-- product-appearance:follow -->')) {
        return html.replace(
          '<!-- product-appearance:follow -->',
          `<script>${appearanceHead(surface, { follow: true })}</script>`
        )
      }
      if (!html.includes('<!-- product-appearance -->')) return
      return html.replace(
        '<!-- product-appearance -->',
        `<script>${appearanceHead(surface)}</script>`
      )
    }
  }
}
