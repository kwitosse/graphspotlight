import { Chrome, Source } from './Chrome'
import { ProofDecision } from './recipes/proof-decision'
import source from './recipes/proof-decision?raw'

export default {
  title: 'Analysis/Scheduling and decisions',
  id: 'proof-decision',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const FollowChecklistOutcome = {
  name: 'Follow a yes-or-no decision',
  render: () => (
    <Chrome>
      <h1>Follow a yes-or-no decision</h1>
      <ProofDecision />
      <Source source={source} />
    </Chrome>
  )
}
