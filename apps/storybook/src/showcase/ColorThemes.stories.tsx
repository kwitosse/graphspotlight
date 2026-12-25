import { Example } from '../Example'
import { ColorThemes } from './ColorThemes'
import source from './ColorThemes?raw'

export default {
  title: 'Nodes and edges/Colors and themes',
  id: 'color-themes'
}

export const PickColors = {
  name: 'Pick a color theme',
  render: () => (
    <Example
      title="Pick a color theme"
      lead="Give a graph a new look with one of five matching sets of colors."
      hint="Choose Ember, then switch the background to dark."
      source={source}
      guide="../docs/concepts/styling.html#ready-made-color-themes"
    >
      <ColorThemes />
    </Example>
  )
}
