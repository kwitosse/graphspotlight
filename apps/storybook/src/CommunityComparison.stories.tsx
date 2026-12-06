import { Chrome, Source } from './Chrome'
import { CommunityComparison } from './recipes/community-comparison'
import source from './recipes/community-comparison?raw'

export default {
  title: 'Explore and filter/Community comparison',
  id: 'community-comparison'
}

export const CompareBoundaries = {
  name: 'Compare community boundaries',
  render: () => (
    <Chrome navigationAfterContent>
      <CommunityComparison />
      <p>
        <a href="../docs/guides/community-comparison.html" target="_top">
          Method, budgets and interpretation
        </a>
      </p>
      <Source source={source} />
    </Chrome>
  )
}
