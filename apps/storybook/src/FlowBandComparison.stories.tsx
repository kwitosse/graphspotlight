import { Chrome, Source } from './Chrome'
import { FlowBandComparison } from './recipes/flow-band-comparison'
import source from './recipes/flow-band-comparison?raw'

export default {
  title: 'Nodes and edges/Flow and width',
  id: 'flow-band-comparison',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareFlowWidths = {
  name: 'Compare Waterpipe and flow bands',
  render: () => (
    <Chrome>
      <FlowBandComparison />
      <p>
        <a href="../docs/guides/flow-band-comparison.html" target="_top">
          Flow comparison method and limits
        </a>
      </p>
      <Source source={source} />
    </Chrome>
  )
}
