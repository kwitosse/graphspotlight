import { Chrome, Source } from './Chrome'
import { Pinboard } from './recipes/selection-tools'
import source from './recipes/selection-tools?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'selection-tools'
}

export const SelectionTools = {
  name: 'Switch tools and select what lies beneath',
  render: () => (
    <Chrome>
      <h1>Switch tools and select what lies beneath</h1>
      <p>
        Choose a tool with the buttons or with V, H and L. Hold the space bar to
        move the board for a moment. Three notes overlap: click them, then click
        again with Alt or Option to go down one note at a time.
      </p>
      <Pinboard />
      <Source source={source} />
    </Chrome>
  )
}
