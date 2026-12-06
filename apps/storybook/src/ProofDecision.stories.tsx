import { Chrome, Source } from './Chrome'
import { ProofDecision } from './recipes/proof-decision'
import source from './recipes/proof-decision?raw'

export default {
  title: 'Integration/Proof checklist decision',
  id: 'proof-decision'
}

export const FollowChecklistOutcome = {
  name: 'Follow a proof checklist outcome',
  render: () => (
    <Chrome>
      <h1>Follow a proof checklist outcome</h1>
      <ProofDecision />
      <Source source={source} />
    </Chrome>
  )
}
