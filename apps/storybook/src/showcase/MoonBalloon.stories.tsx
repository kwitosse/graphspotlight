import { Example } from '../Example'
import { MoonBalloon as Graph } from './MoonBalloon'
import source from './MoonBalloon?raw'

export default { title: 'Layouts/Trees and rings', id: 'balloon-layout' }

export const PlanetsAndMoons = {
  name: 'Give every branch its own circle',
  render: () => (
    <Example
      title="Give every branch its own circle"
      lead="Moons circle their planet, and planets circle the Sun."
      hint="Click Jupiter to list its moons."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
