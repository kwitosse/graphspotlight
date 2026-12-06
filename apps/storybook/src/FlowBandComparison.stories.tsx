import { Chrome, Source } from './Chrome'
import { FlowBandComparison } from './recipes/flow-band-comparison'
import source from './recipes/flow-band-comparison?raw'

export default {
  title: 'Explore and filter/Flow band comparison',
  id: 'flow-band-comparison'
}

export const CompareFlowWidths = {
  name: 'Compare Waterpipe and flow bands',
  render: () => (
    <Chrome navigationAfterContent>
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
