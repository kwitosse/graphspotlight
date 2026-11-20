const legacyKeys = {
  gallery: 'graphora:gallery:appearance:v1',
  explorer: 'graphora:explorer:appearance:v1',
  'csv-import': 'graphora:own-data:appearance:v1',
  docs: 'vitepress-theme-appearance'
}

// Classic head script so persisted appearance is resolved before the first
// paint and remains available if an application bundle is slow or fails.
export function appearanceHead(surface) {
  return `(() => {
    let preference = 'system'
    try {
      const key = 'graphora:appearance:v1'
      const shared = localStorage.getItem(key)
      const stored = shared ?? localStorage.getItem(${JSON.stringify(legacyKeys[surface])})
      if (stored === 'light' || stored === 'dark') preference = stored
      if (shared === null && ['system', 'light', 'dark'].includes(stored)) {
        localStorage.setItem(key, stored)
      }
    } catch {}
    const root = document.documentElement
    const dark = preference === 'dark' ||
      (preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
    root.dataset.appearancePreference = preference
    root.dataset.graphoraTheme = dark ? 'dark' : 'light'
    root.classList.toggle('dark', dark)
    root.style.colorScheme = root.dataset.graphoraTheme
  })()`
}

export function productAppearance(surface) {
  return {
    name: 'graphora-product-appearance',
    transformIndexHtml(html) {
      if (!html.includes('<!-- product-appearance -->')) return
      return html.replace(
        '<!-- product-appearance -->',
        `<script>${appearanceHead(surface)}</script>`
      )
    }
  }
}
