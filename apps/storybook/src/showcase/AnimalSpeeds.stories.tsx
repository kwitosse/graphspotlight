import { Example } from '../Example'
import { AnimalSpeeds as Graph } from './AnimalSpeeds'
import source from './AnimalSpeeds?raw'

export default { title: 'Layouts/Values and time', id: 'scatter-layout' }

export const WeightAndSpeed = {
  name: 'Place nodes by two numbers',
  render: () => (
    <Example
      title="Place nodes by two numbers"
      lead="Weight and speed decide where an animal stands."
      hint="Hover over the lion to see its prey."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
