import {
  parseGexf,
  serializeGexf,
  type GexfExportResult,
  type GexfFailure,
  type GexfOptions,
  type GexfParseResult,
  type GexfScalar,
  type GexfType
} from '@graphspotlight/adapter-gexf'

export const gexfSample = `<gexf xmlns="http://gexf.net/1.3" version="1.3">
  <meta lastmodifieddate="2026-12-01"><creator>Service catalog</creator><description>Service dependencies</description><keywords>gateway,orders</keywords></meta>
  <graph defaultedgetype="directed">
    <attributes class="node">
      <attribute id="requests" title="Requests" type="long">
        <default>9223372036854775807</default>
      </attribute>
    </attributes>
    <nodes><node id="gateway" label="Gateway"/><node id="orders" label="Orders"/></nodes>
    <edges>
      <edge source="gateway" target="orders" kind="http" weight="0.5"/>
      <edge id="return" source="orders" target="gateway" kind="queue"/>
    </edges>
  </graph>
</gexf>`

// The structure Gephi writes: an older namespace and the viz module.
export const gexfVisualSample = `<gexf xmlns="http://www.gexf.net/1.2draft" xmlns:viz="http://www.gexf.net/1.2draft/viz" version="1.2">
  <graph defaultedgetype="undirected" mode="static">
    <nodes>
      <node id="11" label="Valjean">
        <viz:size value="30"/>
        <viz:position x="-87.9" y="6.8" z="0.0"/>
        <viz:color r="245" g="91" b="91"/>
      </node>
      <node id="48" label="Gavroche">
        <viz:size value="18.5"/>
        <viz:position x="87.8" y="-40.4" z="0.0"/>
        <viz:color r="91" g="245" b="91" a="0.6"/>
      </node>
    </nodes>
    <edges>
      <edge id="0" source="11" target="48" weight="3">
        <viz:thickness value="2"/>
        <viz:shape value="dotted"/>
      </edge>
    </edges>
  </graph>
</gexf>`

function exchangeGexf(
  input: string,
  options?: GexfOptions
): [GexfParseResult, GexfExportResult?, GexfParseResult?] {
  const parsed = parseGexf(input, options)
  if (!parsed.ok) return [parsed]
  const output = serializeGexf(parsed.document, options)
  if (!output.ok) return [parsed, output]
  return [parsed, output, parseGexf(output.xml, options)]
}

export function inspectGexf(input: string, maxNodes?: number) {
  const options = maxNodes === undefined ? undefined : { maxNodes }
  const [source, output, roundtrip] = exchangeGexf(input, options)
  const stopped = [source, output, roundtrip].find(
    (stage) => stage?.ok === false
  )
  return {
    ok: source.ok && output?.ok && roundtrip?.ok,
    status: stopped ? describeGexfFailure(stopped) : 'GEXF roundtrip completed',
    document: source.ok
      ? {
          edgeDefault: source.document.edgeDefault,
          parsed: {
            ok: source.ok,
            issues: source.issues.map(({ code, message, itemId }) => ({
              code,
              message,
              itemId
            })),
            issuesTruncated: source.issuesTruncated
          },
          exported: output?.ok
            ? {
                ok: output.ok,
                issues: output.issues.map(({ code, message }) => ({
                  code,
                  message
                })),
                issuesTruncated: output.issuesTruncated,
                dataEntries: output.report.dataEntries
              }
            : undefined,
          meta: source.document.meta && {
            creator: source.document.meta.creator,
            description: source.document.meta.description,
            keywords: source.document.meta.keywords,
            lastmodifieddate: source.document.meta.lastmodifieddate
          },
          nodes: source.document.graph.nodes,
          edges: source.document.graph.edges,
          attributes: source.document.attributes.map(
            ({ id, domain, title, type, defaultValue }) => {
              const schemaType: GexfType = type
              const defaultScalar: GexfScalar | undefined = defaultValue
              return {
                id,
                domain,
                title,
                type: schemaType,
                defaultValue: defaultScalar
              }
            }
          ),
          edgeMetadata: Object.entries(source.document.edgeMetadata).map(
            ([id, { kind, weight }]) => ({ id, kind, weight })
          ),
          generatedEdgeIds: source.report.generatedEdgeIds.map(
            ({ id, ordinal }) => ({ id, ordinal })
          ),
          dataEntries: source.report.dataEntries,
          normalizedTokens: source.report.normalizedTokens,
          normalizedNumericIds: source.report.normalizedNumericIds
        }
      : undefined,
    xml: output?.ok ? output.xml : undefined,
    roundtrip: roundtrip?.ok ? roundtrip.document : undefined
  }
}

function describeGexfFailure(result: GexfFailure) {
  return {
    ok: result.ok,
    issuesTruncated: result.issuesTruncated,
    issues: result.issues.map(({ code, message, severity, itemId, keyId }) => ({
      code,
      message,
      severity,
      itemId,
      keyId
    }))
  }
}
