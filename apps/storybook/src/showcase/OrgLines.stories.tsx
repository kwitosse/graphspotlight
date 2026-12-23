import { Example } from '../Example'
import { OrgLines } from './OrgLines'
import source from './OrgLines?raw'

export default { title: 'Nodes and edges/Edge routing', id: 'shared-lines' }

export const DrawOrgChart = {
  name: 'Join edges into shared lines',
  render: () => (
    <Example
      title="Join edges into shared lines"
      lead="One tidy line per manager reads like the org chart you know."
      hint="Switch to Direct to see the same chart without shared lines."
      source={source}
    >
      <OrgLines />
    </Example>
  )
}
