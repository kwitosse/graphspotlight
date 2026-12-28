import { Example } from '../Example'
import { CompanyTeams as Graph } from './CompanyTeams'
import source from './CompanyTeams?raw'

export default { title: 'Layouts/Trees and rings', id: 'org-chart-layout' }

export const TeamsAndAssistants = {
  name: 'Give each team its own shape',
  render: () => (
    <Example
      title="Give each team its own shape"
      lead="Assistants stand beside the line, and large teams hang in two columns."
      hint="Click Bakery, Shops or Delivery, and the buttons change only that team."
      guide="../docs/concepts/structural-layouts.html#organization-charts"
      source={source}
    >
      <Graph />
    </Example>
  )
}
