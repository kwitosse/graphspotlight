import { Example } from '../Example'
import { FindCrowds } from './FindCrowds'
import source from './FindCrowds?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'find-crowds'
}

export const ShowDensity = {
  name: 'See where a graph is crowded',
  render: () => (
    <Example
      title="See where a graph is crowded"
      lead="Contour lines reveal the busy places that disappear in 1,400 overlapping dots."
      hint="Switch to Rides only and back, then zoom in on Old Town."
      source={source}
    >
      <FindCrowds />
    </Example>
  )
}
