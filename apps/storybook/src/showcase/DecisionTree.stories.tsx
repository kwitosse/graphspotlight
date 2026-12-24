import { Example } from '../Example'
import { PlantDoctor } from './DecisionTree'
import source from './DecisionTree?raw'

export default {
  title: 'Analysis/Scheduling and decisions',
  id: 'decision-tree'
}

export const ExplainDecision = {
  name: 'Show how a decision was reached',
  render: () => (
    <Example
      title="Show how a decision was reached"
      lead="Click any result to see the questions and answers that lead to it."
      hint="Click Mist the leaves and follow the blue line back to the first question."
      source={source}
    >
      <PlantDoctor />
    </Example>
  )
}
