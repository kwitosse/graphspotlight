import {
  parseGraphMl,
  serializeGraphMl,
  type GraphMlExportResult,
  type GraphMlFailure,
  type GraphMlOptions,
  type GraphMlParseResult,
  type GraphMlScalar,
  type GraphMlType,
  type GraphMlDomain
} from '@graphspotlight/adapter-graphml'

export const graphMlSample = `<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="requests" for="node" attr.name="Requests" attr.type="long">
    <default>9223372036854775807</default>
  </key>
  <key id="team" for="graph" attr.type="string"/>
  <graph id="services" edgedefault="directed">
    <data key="team">Operations</data>
    <node id="gateway"/>
    <node id="orders"><data key="requests">42</data></node>
    <edge id="route" source="gateway" target="orders"/>
    <edge id="return" source="orders" target="gateway" directed="false"/>
  </graph>
</graphml>`

// #region compound
export const graphMlCompoundSample = `<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph id="topology" edgedefault="directed">
    <node id="gateway"/>
    <node id="region-01">
      <graph id="region-members" edgedefault="directed">
        <node id="team-02">
          <graph id="team-members" edgedefault="undirected">
            <node id="sender"><port name="out"/></node>
            <node id="receiver"><port name="in"/></node>
            <edge id="request" source="sender" target="receiver"
              sourceport="out" targetport="in" directed="true"/>
          </graph>
        </node>
      </graph>
    </node>
  </graph>
</graphml>`

export const graphMlMissingPortSample = `<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <graph id="topology" edgedefault="directed">
    <node id="sender"/>
    <node id="receiver"/>
    <edge id="request" source="sender" target="receiver" targetport="missing"/>
  </graph>
</graphml>`
// #endregion compound

function exchangeGraphMl(
  input: string,
  options?: GraphMlOptions
): [GraphMlParseResult, GraphMlExportResult?, GraphMlParseResult?] {
  const parsed = parseGraphMl(input, options)
  if (!parsed.ok) return [parsed]
  const output = serializeGraphMl(parsed.document, options)
  if (!output.ok) return [parsed, output]
  return [parsed, output, parseGraphMl(output.xml, options)]
}

export function inspectGraphMl(input: string, maxNodes?: number) {
  const options = maxNodes === undefined ? undefined : { maxNodes }
  const [source, output, roundtrip] = exchangeGraphMl(input, options)
  const stopped = [source, output, roundtrip].find(
    (stage) => stage?.ok === false
  )
  return {
    ok: source.ok && output?.ok && roundtrip?.ok,
    status: stopped
      ? describeGraphMlFailure(stopped)
      : 'GraphML roundtrip completed',
    document: source.ok
      ? {
          graphId: source.document.graphId,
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
          graphData: source.document.graphData,
          nodes: source.document.graph.nodes,
          edges: source.document.graph.edges,
          keys: source.document.keys.map(
            ({ id, domain, type, name, defaultValue }) => {
              const scope: GraphMlDomain = domain
              const schemaType: GraphMlType = type
              const defaultScalar: GraphMlScalar | undefined = defaultValue
              return {
                id,
                domain: scope,
                type: schemaType,
                name,
                defaultValue: defaultScalar
              }
            }
          ),
          generatedEdgeIds: source.report.generatedEdgeIds.map(
            ({ id, ordinal, originalId }) => ({ id, ordinal, originalId })
          ),
          dataEntries: source.report.dataEntries,
          normalizedNumericIds: source.report.normalizedNumericIds
        }
      : undefined,
    xml: output?.ok ? output.xml : undefined,
    roundtrip: roundtrip?.ok ? roundtrip.document : undefined
  }
}

function describeGraphMlFailure(result: GraphMlFailure) {
  return {
    ok: result.ok,
    issuesTruncated: result.issuesTruncated,
    issues: result.issues.map(
      ({ code, message, severity, line, column, itemId, keyId }) => ({
        code,
        message,
        severity,
        line,
        column,
        itemId,
        keyId
      })
    )
  }
}
