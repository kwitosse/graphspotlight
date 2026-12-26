import { Example } from '../Example'
import { ServerHoneycomb as Graph } from './ServerHoneycomb'
import source from './ServerHoneycomb?raw'

export default { title: 'Layouts/Lines and grids', id: 'honeycomb-layout' }

export const BusyServers = {
  name: 'Fill a honeycomb',
  render: () => (
    <Example
      title="Fill a honeycomb"
      lead="127 servers side by side. The busiest are in the middle."
      hint="Move over the cells to read the load of each server."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
