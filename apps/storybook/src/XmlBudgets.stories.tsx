import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  compareXmlBudgets,
  xmlBudgets,
  type XmlBudget
} from './recipes/xml-limits'
import source from './recipes/xml-limits?raw'

export default {
  title: 'Import, export and integrate/XML input budgets',
  id: 'xml-budgets'
}

export const CompareInputLimits = {
  name: 'Compare GraphML and GEXF input limits',
  render: function XmlBudgets() {
    const [budget, setBudget] = useState<XmlBudget>('Graph nodes')
    const results = compareXmlBudgets(budget)
    return (
      <Chrome>
        <h1>Compare GraphML and GEXF input limits</h1>
        <p>
          Lower one parser budget to 1 and compare the SDK diagnostics for the
          same type of boundary.
        </p>
        <label>
          Parser budget{' '}
          <select
            value={budget}
            onChange={(event) => setBudget(event.target.value as XmlBudget)}
          >
            {xmlBudgets.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <table>
          <caption>Parser results</caption>
          <thead>
            <tr>
              <th scope="col">Format</th>
              <th scope="col">Result</th>
              <th scope="col">Last diagnostic</th>
              <th scope="col">Retained</th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => (
              <tr key={result.format}>
                <th scope="row">{result.format}</th>
                <td>{result.accepted ? 'Accepted' : 'Rejected'}</td>
                <td>
                  {result.diagnostic} {result.message}
                </td>
                <td>
                  {result.retained}
                  {result.issuesTruncated ? ' (truncated)' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Source source={source} />
      </Chrome>
    )
  }
}
