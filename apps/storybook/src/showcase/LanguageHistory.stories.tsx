import { Example } from '../Example'
import { LanguageHistory as Graph } from './LanguageHistory'
import source from './LanguageHistory?raw'

export default { title: 'Layouts/Values and time', id: 'timeline-layout' }

export const ProgrammingLanguages = {
  name: 'Place nodes by date',
  render: () => (
    <Example
      title="Place nodes by date"
      lead="Each programming language stands at the year of its first release."
      hint="Hover over C to see which languages took ideas from it."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
