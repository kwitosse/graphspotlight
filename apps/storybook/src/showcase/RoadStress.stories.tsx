import { Example } from '../Example'
import { RoadStress as Graph } from './RoadStress'
import source from './RoadStress?raw'

export default { title: 'Layouts/Values and time', id: 'stress-layout' }

export const CitiesFromDistances = {
  name: 'Turn distances into a map',
  render: () => (
    <Example
      title="Turn distances into a map"
      lead="Nobody told the layout where these cities are, only how long the roads are."
      hint="Compare it with a map of Germany. It can be turned or mirrored."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
