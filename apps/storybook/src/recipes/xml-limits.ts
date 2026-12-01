import { parseGexf, type GexfOptions } from '@graphspotlight/adapter-gexf'
import {
  parseGraphMl,
  type GraphMlOptions
} from '@graphspotlight/adapter-graphml'
import { graphMlSample } from './graphml-exchange.js'
import { gexfSample } from './gexf-exchange.js'

type Budget = GexfOptions & GraphMlOptions

const budgets = {
  'UTF-8 bytes': { maxBytes: 1 },
  'XML elements': { maxElements: 1 },
  'Nesting depth': { maxDepth: 1 },
  'Graph nodes': { maxNodes: 1 },
  'Graph edges': { maxEdges: 1 },
  'Schema keys': { maxKeys: 1 },
  'Effective data entries': { maxDataEntries: 1 },
  'Decoded text': { maxTextCharacters: 1 },
  'Scalar length': { maxValueCharacters: 1 },
  'Identity length': { maxIdCharacters: 1 },
  'Attributes per element': { maxAttributes: 1 },
  'Retained diagnostics': { maxIssues: 1 }
} satisfies Record<string, Budget>

export type XmlBudget = keyof typeof budgets
export const xmlBudgets = Object.keys(budgets) as XmlBudget[]

const gexfWithKeys = gexfSample.replace(
  '</attributes>',
  '<attribute id="service" title="Service" type="string"><default>orders</default></attribute></attributes>'
)

export function compareXmlBudgets(name: XmlBudget) {
  const options = budgets[name]
  const diagnostic = name === 'Retained diagnostics'
  const schema =
    ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="urn:unused"'
  const graphMl = parseGraphMl(
    diagnostic
      ? graphMlSample
          .replace('<graphml ', '<graphml' + schema + ' ')
          .replace('target="orders"', 'target="unknown"')
      : graphMlSample,
    options
  )
  const gexf = parseGexf(
    diagnostic
      ? gexfWithKeys
          .replace('<gexf ', '<gexf' + schema + ' ')
          .replace('target="orders"', 'target="unknown"')
      : gexfWithKeys,
    options
  )
  return [
    {
      format: 'GraphML',
      accepted: graphMl.ok,
      diagnostic: graphMl.issues.at(-1)?.code,
      message: graphMl.issues.at(-1)?.message,
      retained: graphMl.issues.length,
      issuesTruncated: graphMl.issuesTruncated
    },
    {
      format: 'GEXF',
      accepted: gexf.ok,
      diagnostic: gexf.issues.at(-1)?.code,
      message: gexf.issues.at(-1)?.message,
      retained: gexf.issues.length,
      issuesTruncated: gexf.issuesTruncated
    }
  ]
}
