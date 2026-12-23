import { Example } from '../Example'
import { SaveViews } from './SaveViews'
import source from './SaveViews?raw'

export default {
  title: 'Interaction and filtering/Saved views',
  id: 'save-views'
}

export const SaveAndReturn = {
  name: 'Save a view and return to it',
  render: () => (
    <Example
      title="Save a view and return to it"
      lead="Bookmark a camera position and selection, then come back with one click."
      hint="Open Shops. Then move the graph, select a node and save your own view."
      source={source}
    >
      <SaveViews />
    </Example>
  )
}
