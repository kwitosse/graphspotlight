import { Example } from '../Example'
import { TrainsBehindEdges } from './SummaryEdges'
import source from './SummaryEdges?raw'

export default { title: 'Groups/Clustering and packing', id: 'summary-edges' }

export const ListLinksBehindEdge = {
  name: 'See the links behind a summary edge',
  render: () => (
    <Example
      title="See the links behind a summary edge"
      lead="Combine many links into one thick edge and still get back to every single one."
      hint="Click the edge between Germany and Austria."
      source={source}
    >
      <TrainsBehindEdges />
    </Example>
  )
}
