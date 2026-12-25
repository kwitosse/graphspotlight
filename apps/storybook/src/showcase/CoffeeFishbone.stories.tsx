import { Example } from '../Example'
import { CoffeeFishbone as Graph } from './CoffeeFishbone'
import source from './CoffeeFishbone?raw'

export default { title: 'Layouts/Trees and rings', id: 'fishbone-layout' }

export const BitterCoffee = {
  name: 'Find the causes of a problem',
  render: () => (
    <Example
      title="Find the causes of a problem"
      lead="The problem is the head of the fish, and possible causes are its bones."
      hint="Click a cause to mark it as checked."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
