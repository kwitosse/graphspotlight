import { Example } from '../Example'
import { MealColumns as Graph } from './MealColumns'
import source from './MealColumns?raw'

export default { title: 'Layouts/Lanes', id: 'columns-layout' }

export const IngredientsToDays = {
  name: 'Sort nodes into columns',
  render: () => (
    <Example
      title="Sort nodes into columns"
      lead="Ingredients, dishes and days each get a column of their own."
      hint="Hover over Onions to see every dish and day that needs them."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
