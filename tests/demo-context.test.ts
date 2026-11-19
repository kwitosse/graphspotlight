import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error Node assembly helper is deliberately JavaScript.
import { renderDemoContext } from '../scripts/demo-context.mjs'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(
  readFileSync(resolve(root, 'examples/manifest.json'), 'utf8')
)
const example = manifest.examples.find(
  (entry: { id: string }) => entry.id === 'vanilla-basic'
)

describe('initial dataset and relevant public API context', () => {
  it('validates each source-backed manifest API target and stays initially closed', () => {
    for (const entry of manifest.examples) {
      const html = renderDemoContext(entry, root)
      expect(html).toContain('<details class="example-context">')
      expect(html).toContain('Startup context')
      expect(html).not.toContain(' open')
      expect(html).toContain(entry.apiLinks[0].path)
    }
  })

  it('escapes metadata text and rejects unsafe or absent API targets', () => {
    const dataContext = { kind: 'sample', description: '<script>& sample' }
    const html = renderDemoContext(
      {
        ...example,
        dataContext,
        apiLinks: [{ ...example.apiLinks[0], label: '<API>&' }]
      },
      root
    )
    expect(html).toContain('&lt;script&gt;&amp; sample')
    expect(html).toContain('&lt;API&gt;&amp;')
    for (const path of [
      'javascript:alert(1)',
      '/docs/api/reference/modules/../../index.html',
      '/docs/api/reference/modules/missing.html',
      '/docs/api/reference/modules/a".html'
    ]) {
      expect(() =>
        renderDemoContext(
          { ...example, apiLinks: [{ label: 'API', path }] },
          root
        )
      ).toThrow('Invalid example API target')
    }
  })

  it('keeps the extension optional and rejects unexplained dataset kinds', () => {
    expect(renderDemoContext({}, root)).toBe('')
    expect(() =>
      renderDemoContext(
        { ...example, dataContext: { kind: 'live', description: 'Unknown' } },
        root
      )
    ).toThrow('Invalid dataset context')
  })
})
