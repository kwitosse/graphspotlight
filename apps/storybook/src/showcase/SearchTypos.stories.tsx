import { Example } from '../Example'
import { SearchTypos } from './SearchTypos'
import source from './SearchTypos?raw'

export default {
  title: 'Interaction and filtering/Search and lists',
  id: 'search-with-typos'
}

export const FindDespiteTypos = {
  name: 'Find a node despite typos',
  render: () => (
    <Example
      title="Find a node despite typos"
      lead="The right composer lights up, even when the name is misspelled."
      hint="Type mosart or shopin."
      source={source}
    >
      <SearchTypos />
    </Example>
  )
}
