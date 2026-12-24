import { Example } from '../Example'
import { Minimap } from './Minimap'
import source from './Minimap?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'minimap'
}

export const AddMinimap = {
  name: 'Keep the overview with a minimap',
  render: () => (
    <Example
      title="Keep the overview with a minimap"
      lead="See which part of a large graph you are looking at, and jump anywhere."
      hint="Drag the frame inside the minimap."
      source={source}
    >
      <Minimap />
    </Example>
  )
}
