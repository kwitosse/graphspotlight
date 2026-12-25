import { Example } from '../Example'
import { OlympicSpiral as Graph } from './OlympicSpiral'
import source from './OlympicSpiral?raw'

export default { title: 'Layouts/Lines and grids', id: 'spiral-layout' }

export const OlympicCities = {
  name: 'Wind a long list into a spiral',
  render: () => (
    <Example
      title="Wind a long list into a spiral"
      lead="All Summer Olympics so far, from the first one in the middle to the latest outside."
      hint="Click London to see when the Games came back."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
