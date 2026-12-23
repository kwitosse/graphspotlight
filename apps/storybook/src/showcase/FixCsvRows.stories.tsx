import { Example } from '../Example'
import { FixCsvRows } from './FixCsvRows'
import source from './FixCsvRows?raw'

export default {
  title: 'Editing, import and export/Lists and tables',
  id: 'fix-csv-rows'
}

export const ShowMistakesInTheRow = {
  name: 'Show CSV mistakes next to the row',
  render: () => (
    <Example
      title="Show CSV mistakes next to the row"
      lead="The import names the line and column of every problem, so people can fix it on the spot."
      hint="Correct “Lyno” to “Lyon” and the missing line appears."
      source={source}
      guide="../docs/guides/csv-import.html"
    >
      <FixCsvRows />
    </Example>
  )
}
