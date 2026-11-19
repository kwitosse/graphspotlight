import { existsSync } from 'node:fs'
import path from 'node:path'

export const dataContextKinds = {
  sample: 'Sample',
  'sample-or-local-input': 'Sample or local input',
  'pinned-source': 'Pinned source',
  'sample-or-pinned-source': 'Sample or pinned source'
}

export function renderDemoContext(example, root) {
  if (!example.dataContext) return ''
  const { kind, description } = example.dataContext
  if (!Object.hasOwn(dataContextKinds, kind) || !description?.trim()) {
    throw new Error(`Invalid dataset context: ${example.id}`)
  }
  const links = example.apiLinks ?? []
  if (!links.length) throw new Error(`Missing relevant API: ${example.id}`)
  const api = links
    .map(({ label, path: href }) => {
      if (
        !label?.trim() ||
        !/^\/docs\/api\/reference\/(?:modules|functions|classes|interfaces|types)\/[a-zA-Z0-9_.-]+\.html$/.test(
          href
        ) ||
        !existsSync(path.join(root, href.slice(1)))
      )
        throw new Error(`Invalid example API target: ${href}`)
      return `<a href="${href}" target="_top">${escapeText(label)}</a>`
    })
    .join(' · ')
  return (
    '<details class="example-context">' +
    '<summary>Data &amp; API</summary>' +
    '<div class="example-context-body">' +
    `<p><strong>Startup context · ${dataContextKinds[kind]}</strong></p>` +
    `<p>${escapeText(description)}</p>` +
    `<p>Public API: ${api}</p></div></details>`
  )
}

function escapeText(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
