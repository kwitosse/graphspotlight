import { Example } from '../Example'
import { TwoPages } from './TwoPages'
import source from './TwoPages?raw'

export default {
  title: 'Editing, import and export/Image and print export',
  id: 'two-pages'
}

export const PrintAcrossPages = {
  name: 'Print a wide graph on two pages',
  render: () => (
    <Example
      title="Print a wide graph on two pages"
      lead="Both sheets share one scale, so the lines meet when you lay them side by side."
      hint="Follow the red line from the airport across the gap, then print it."
      source={source}
      guide="../docs/guides/two-sheet-print.html"
    >
      <TwoPages />
    </Example>
  )
}
