import { Chrome, Source } from './Chrome'
import { CommunityComparison } from './recipes/community-comparison'
import source from './recipes/community-comparison?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'community-comparison',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareBoundaries = {
  name: 'Compare two ways to find communities',
  render: () => (
    <Chrome>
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
