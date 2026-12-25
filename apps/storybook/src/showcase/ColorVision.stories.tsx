import { Example } from '../Example'
import { ColorVision } from './ColorVision'
import source from './ColorVision?raw'

export default {
  title: 'Nodes and edges/Colors and themes',
  id: 'color-vision'
}

export const CheckColors = {
  name: 'See colors as color-blind people do',
  render: () => (
    <Example
      title="See colors as color-blind people do"
      lead="About one in twelve men sees fewer colors. The groups should stay apart for them too."
      hint="Switch between the four kinds of vision and compare the groups."
      source={source}
      guide="../docs/concepts/styling.html#ready-made-color-themes"
    >
      <ColorVision />
    </Example>
  )
}
