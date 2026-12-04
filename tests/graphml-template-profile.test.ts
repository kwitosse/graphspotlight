import { parseGraphMl } from '@graphspotlight/adapter-graphml'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  legacyFixture,
  nestedFixture
} from '../examples/vanilla/graphml-profile/src/fixtures.js'
import {
  parseTemplateDocument,
  profileVersionKey,
  sidecarKey
} from '../examples/vanilla/graphml-profile/src/profile.js'
import {
  openTemplate,
  writeTemplate
} from '../examples/vanilla/graphml-profile/src/sidecar.js'

describe('versioned GraphML template example', () => {
  it.each([1, 2])(
    'preserves nonreserved keys and defaults in profile %i regardless of prefix',
    async (version) => {
      const base =
        version === 1
          ? legacyFixture
          : (await writeTemplate(await openTemplate(legacyFixture))).xml
      const xml = base
        .replace(
          '<graph id=',
          '<key id="gs_tpl_customer" attr.name="Customer" for="all" attr.type="string"><default>opaque</default></key><key id="customer" for="graph" attr.type="string"/><graph id='
        )
        .replace(
          '<data key="gs_tpl_version">',
          '<data key="customer">unprefixed</data><data key="gs_tpl_version">'
        )
        .replace(
          '<node id="001">',
          '<node id="001"><data key="gs_tpl_customer">override</data>'
        )
      const opened = await openTemplate(xml)
      const exported = await writeTemplate(opened)
      const { document } = await openTemplate(exported.xml)
      expect(opened.migratedFrom).toBe(version === 1 ? 1 : null)
      expect(document).toEqual(opened.document)
      expect(document.keys.find(({ id }) => id === 'gs_tpl_customer')).toEqual({
        id: 'gs_tpl_customer',
        name: 'Customer',
        domain: 'all',
        type: 'string',
        defaultValue: 'opaque'
      })
      expect(document.graphData).toMatchObject({
        gs_tpl_customer: 'opaque',
        customer: 'unprefixed'
      })
      expect(document.graph.nodes[0].data?.gs_tpl_customer).toBe('override')
      expect(document.graph.nodes[1].data?.gs_tpl_customer).toBe('opaque')
      expect(document.graph.edges?.[0].data?.gs_tpl_customer).toBe('opaque')
    }
  )

  it('rejects a legacy reserved alias in current profile before publishing it', async () => {
    const { xml } = await writeTemplate(await openTemplate(legacyFixture))
    await expect(
      openTemplate(
        xml.replace(
          '<graph id=',
          '<key id="gs_tpl_title" for="node" attr.type="string"/><graph id='
        )
      )
    ).rejects.toMatchObject({
      code: 'PROFILE_KEY',
      message: expect.stringContaining('Reserved key gs_tpl_title')
    })
  })

  it('migrates a synthetic legacy file and retains the flat graph, styles, sizes, and unrelated scalars', async () => {
    const old = await openTemplate(legacyFixture)
    const first = await writeTemplate(old)
    const current = await openTemplate(first.xml)
    expect(old.migratedFrom).toBe(1)
    expect(current.migratedFrom).toBeNull()
    expect(current.document.graphData).toEqual({
      [profileVersionKey]: 2,
      [sidecarKey]: false,
      inventory: '9223372036854775807'
    })
    expect(current.document.graphId).toBe('template')
    expect(current.document.edgeDefault).toBe('directed')
    expect(current.document.graph.nodes.map(({ id }) => id)).toEqual([
      '001',
      '002',
      '003'
    ])
    expect(
      current.document.graph.edges?.map(({ id, source, target, directed }) => [
        id,
        source,
        target,
        directed
      ])
    ).toEqual([
      ['001', '001', '002', true],
      ['parallel', '001', '002', true],
      ['peer', '002', '003', false],
      ['loop', '003', '003', true]
    ])
    expect(current.document.graph.nodes[0].data).toEqual({
      gs_tpl_node_label: 'Gate & relay',
      gs_tpl_node_width: 90,
      gs_tpl_node_height: 32,
      gs_tpl_node_fill: '#176784',
      inventory: '9223372036854775807'
    })
    expect(current.document.graph.nodes[1].data?.gs_tpl_node_width).toBe(80)
    expect(
      current.document.keys.find(({ id }) => id === 'gs_tpl_node_width')
    ).toMatchObject({ type: 'double', defaultValue: 80 })
    expect(current.document.graph.edges?.[0].data).toEqual({
      gs_tpl_edge_label: 'Depends on',
      gs_tpl_edge_stroke: '#223344',
      gs_tpl_edge_width: 1.5,
      inventory: '9223372036854775807'
    })
    expect(first.xml).not.toContain('gs_tpl_width_px')
    expect(first.sidecar).toBeUndefined()
    expect(await writeTemplate(current)).toEqual(first)
  })
  it('accepts subpixel dimensions in the current profile', async () => {
    const { xml } = await writeTemplate(await openTemplate(legacyFixture))
    const current = await openTemplate(
      xml.replace('>90</data>', '>90.25</data>')
    )
    expect(current.document.graph.nodes[0].data?.gs_tpl_node_width).toBe(90.25)
  })
  it('rejects write-time ID or direction normalization', async () => {
    const { document } = await openTemplate(legacyFixture)
    await expect(
      writeTemplate({
        document: { ...document, graph: { nodes: [{ id: 1 }], edges: [] } }
      })
    ).rejects.toMatchObject({ code: 'PROFILE_ID' })
    await expect(
      writeTemplate({
        document: {
          ...document,
          graph: {
            nodes: [{ id: '1' }, { id: '2' }],
            edges: [{ id: 'link', source: 1, target: '2', directed: true }]
          }
        }
      })
    ).rejects.toMatchObject({ code: 'PROFILE_ID' })
    await expect(
      writeTemplate({
        document: {
          ...document,
          graph: {
            nodes: [{ id: '1' }, { id: '2' }],
            edges: [{ id: 'link', source: '1', target: '2' }]
          }
        }
      })
    ).rejects.toMatchObject({ code: 'PROFILE_DIRECTION' })
  })
  it.each([
    [
      'unknown version',
      (xml: string) => xml.replace('>1</data>', '>99</data>'),
      'PROFILE_VERSION'
    ],
    [
      'negative size',
      (xml: string) => xml.replace('>90</data>', '>-90</data>'),
      'PROFILE_VALUE'
    ],
    [
      'invalid style',
      (xml: string) => xml.replace('#176784', 'url(external)'),
      'PROFILE_VALUE'
    ],
    [
      'version collision',
      (xml: string) =>
        xml.replace(
          '<graph id=',
          '<key id="gs_tpl_node_label" for="node" attr.type="string"/><graph id='
        ),
      'PROFILE_KEY'
    ],
    [
      'wrong key domain',
      (xml: string) =>
        xml.replace('gs_tpl_title" for="node"', 'gs_tpl_title" for="all"'),
      'PROFILE_KEY'
    ],
    [
      'missing dimension',
      (xml: string) => xml.replace('<default>32</default>', ''),
      'PROFILE_SIZE'
    ],
    [
      'implicit version',
      (xml: string) =>
        xml.replace(
          '<key id="gs_tpl_version" for="graph" attr.type="int"/>',
          '<key id="gs_tpl_version" for="graph" attr.type="int"><default>1</default></key>'
        ),
      'PROFILE_MARKER'
    ]
  ])('rejects %s before publishing a profile', async (_name, change, code) => {
    await expect(openTemplate(change(legacyFixture))).rejects.toMatchObject({
      code
    })
  })
  it('preserves the ordinary flat adapter and its atomic compound and port rejection', async () => {
    const flat =
      '<graphml xmlns="http://graphml.graphdrawing.org/xmlns"><graph edgedefault="directed"><node id="001"/></graph></graphml>'
    expect(parseGraphMl(flat).ok).toBe(true)
    await expect(openTemplate(flat)).rejects.toMatchObject({
      code: 'PROFILE_VERSION'
    })
    for (const markup of [
      '<port name="out"/>',
      '<graph edgedefault="directed"><node id="child"/></graph>'
    ]) {
      const result = parseGraphMl(
        flat.replace('<node id="001"/>', '<node id="001">' + markup + '</node>')
      )
      expect(result).toMatchObject({
        ok: false,
        issues: [{ code: 'GRAPHML_UNSUPPORTED' }]
      })
      expect(result).not.toHaveProperty('document')
    }
  })
})

describe('explicit template sidecar', () => {
  let bundle: { xml: string; sidecar?: string }
  beforeAll(async () => {
    const { document } = parseTemplateDocument(legacyFixture)
    bundle = await writeTemplate({
      document: {
        ...document,
        graphData: { ...document.graphData, [sidecarKey]: true }
      },
      structure: nestedFixture
    })
  })
  it('roundtrips stable nested groups and directed port bindings on parallel edges and a loop', async () => {
    const current = await openTemplate(bundle.xml, bundle.sidecar)
    expect(current.structure).toEqual(nestedFixture)
    expect(current.document.graph.edges).toHaveLength(4)
    expect(await writeTemplate(current)).toEqual(bundle)
    expect(
      (
        await openTemplate(
          bundle.xml.replace('<graphml', '<!--format--><graphml'),
          bundle.sidecar
        )
      ).structure
    ).toEqual(nestedFixture)
  })
  it('refuses absent, unexpected, and mismatched partners', async () => {
    await expect(openTemplate(bundle.xml)).rejects.toMatchObject({
      code: 'SIDECAR_REQUIRED'
    })
    await expect(
      openTemplate(legacyFixture, bundle.sidecar)
    ).rejects.toMatchObject({ code: 'SIDECAR_REQUIRED' })
    await expect(
      openTemplate(
        bundle.xml.replace('Gate &amp; relay', 'Different gate'),
        bundle.sidecar
      )
    ).rejects.toMatchObject({ code: 'SIDECAR_GRAPH' })
    const { document } = parseTemplateDocument(bundle.xml)
    await expect(writeTemplate({ document })).rejects.toMatchObject({
      code: 'SIDECAR_REQUIRED'
    })
  })
  it.each([
    [
      'unknown parent',
      (rows: unknown[][]) => {
        rows[2][0] = ['region', 'absent', ['001']]
      }
    ],
    [
      'parent cycle',
      (rows: unknown[][]) => {
        rows[2][0] = ['region', 'relays', ['001']]
      }
    ],
    [
      'unknown direct member',
      (rows: unknown[][]) => {
        rows[2][0] = ['region', null, ['absent']]
      }
    ],
    [
      'duplicate membership',
      (rows: unknown[][]) => {
        rows[2][1] = ['relays', 'region', ['001']]
      }
    ],
    [
      'duplicate group ID',
      (rows: unknown[][]) => {
        rows[2].push(['region', null, []])
      }
    ],
    [
      'unknown port owner',
      (rows: unknown[][]) => {
        rows[3].push(['missing', 'out'])
      }
    ],
    [
      'duplicate port',
      (rows: unknown[][]) => {
        rows[3].push(['001', 'out'])
      }
    ],
    [
      'wrong endpoint owner',
      (rows: unknown[][]) => {
        rows[4][0] = ['001', 'in', 'out']
      }
    ],
    [
      'duplicate assignment',
      (rows: unknown[][]) => {
        rows[4].push(['001', 'out', 'in'])
      }
    ],
    [
      'unknown edge',
      (rows: unknown[][]) => {
        rows[4].push(['missing', 'out', 'in'])
      }
    ],
    [
      'undirected port edge',
      (rows: unknown[][]) => {
        rows[4].push(['peer', 'in', 'out'])
      }
    ],
    [
      'empty assignment',
      (rows: unknown[][]) => {
        rows[4][0] = ['001', null, null]
      }
    ]
  ])('rejects %s atomically', async (_name, mutate) => {
    const rows = JSON.parse(bundle.sidecar!)
    mutate(rows)
    await expect(
      openTemplate(bundle.xml, JSON.stringify(rows))
    ).rejects.toMatchObject({ code: 'SIDECAR_STRUCTURE' })
  })
  it('enforces version, byte, array and depth bounds', async () => {
    const parse = () => JSON.parse(bundle.sidecar!)
    const unknown = parse()
    unknown[0] = 2
    await expect(
      openTemplate(bundle.xml, JSON.stringify(unknown))
    ).rejects.toMatchObject({ code: 'SIDECAR_VERSION' })
    const deep = parse()
    deep[2] = Array.from({ length: 17 }, (_, i) => [
      'g' + i,
      i ? 'g' + (i - 1) : null,
      []
    ])
    await expect(
      openTemplate(bundle.xml, JSON.stringify(deep))
    ).rejects.toMatchObject({ code: 'SIDECAR_LIMIT' })
    const many = parse()
    many[2] = Array.from({ length: 257 }, (_, i) => ['g' + i, null, []])
    await expect(
      openTemplate(bundle.xml, JSON.stringify(many))
    ).rejects.toMatchObject({ code: 'SIDECAR_LIMIT' })
    await expect(
      openTemplate(bundle.xml, 'ä'.repeat(140_000))
    ).rejects.toMatchObject({ code: 'SIDECAR_LIMIT' })
    await expect(openTemplate(bundle.xml, '{{')).rejects.toMatchObject({
      code: 'SIDECAR_JSON'
    })
    await expect(openTemplate(bundle.xml, '{}')).rejects.toMatchObject({
      code: 'SIDECAR_STRUCTURE'
    })
  })
})
