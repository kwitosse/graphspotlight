import { describe, expect, it } from 'vitest'
import {
  defaultMapping,
  maxSource,
  processJob
} from '../examples/vanilla/csv-import/src/import-data'
import {
  defaultPresentation,
  validatePresentation
} from '../examples/vanilla/csv-import/src/presentation'
import { createRecipe } from '../examples/vanilla/csv-import/src/recipes'

describe('own-data playground contract', () => {
  it('builds custom JSON records with exact typed IDs and positioned nodes', async () => {
    const result = await processJob({
      action: 'import',
      config: defaultPresentation,
      draft: {
        format: 'json',
        nodes: JSON.stringify({
          nodes: [{ key: 1 }, { key: '01' }],
          edges: [{ from: 1, to: '01' }]
        }),
        edges: 'ignored'
      },
      mapping: {
        ...defaultMapping,
        'node-id': 'key',
        'edge-source': 'from',
        'edge-target': 'to'
      }
    })
    expect(result).toMatchObject({
      ok: true,
      graph: {
        nodes: [
          {
            id: 1,
            data: { key: 1 },
            position: { x: expect.any(Number), y: expect.any(Number) }
          },
          {
            id: '01',
            data: { key: '01' },
            position: { x: expect.any(Number), y: expect.any(Number) }
          }
        ],
        edges: [{ source: 1, target: '01' }]
      }
    })
  })

  it('checks source/record limits and bounds preview independently of the import', async () => {
    const preview = (nodes: string) =>
      processJob({
        action: 'preview',
        draft: { format: ',', nodes, edges: '' }
      })
    await expect(preview('x'.repeat(maxSource + 1))).resolves.toMatchObject({
      ok: false,
      issues: [expect.stringMatching(/character limit/)]
    })
    await expect(
      preview('id\n' + Array.from({ length: 1_001 }, (_, id) => id).join('\n'))
    ).resolves.toMatchObject({
      ok: false,
      issues: [expect.stringMatching(/1,000 rows/)]
    })
    const result = await preview(
      'id\n' + Array.from({ length: 37 }, (_, id) => id).join('\n')
    )
    expect(result).toMatchObject({
      ok: true,
      preview: { nodes: { count: 37 } }
    })
    if (result.ok && 'preview' in result)
      expect(result.preview.nodes.rows).toHaveLength(5)
  })

  it('uses bounded diagnostic text and preserves original physical line numbers', async () => {
    const result = await processJob({
      action: 'import',
      config: defaultPresentation,
      draft: {
        format: ',',
        nodes: 'id,label\n001,"Line\n break"\n' + '001,Repeat\n'.repeat(25),
        edges: ''
      },
      mapping: defaultMapping
    })
    expect(result).toMatchObject({ ok: false })
    if (!result.ok) {
      expect(result.issues).toHaveLength(12)
      expect(result.issues[0]).toContain('nodes line 4 (id)')
      expect(result.issues.at(-1)).toBe('Further diagnostics omitted.')
    }
  })

  it('allowlists values before generating static-module recipes', () => {
    expect(() =>
      validatePresentation({ ...defaultPresentation, layout: 'foreign' })
    ).toThrow(/supported layout/)
    const config = validatePresentation({
      ...defaultPresentation,
      layout: 'grid',
      unwanted: () => 'secret'
    })
    expect(config).not.toHaveProperty('unwanted')
    for (const kind of ['vanilla', 'react'] as const) {
      const recipe = createRecipe(kind, config)
      expect(recipe).toContain(
        "import { createGridLayout } from '@graphspotlight/layouts'"
      )
      expect(recipe).toContain('parseRawGraphJson(await file.text())')
      expect(recipe).not.toMatch(/eval\(|fetch\(|secret/)
    }
  })
})
