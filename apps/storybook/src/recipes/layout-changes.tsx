import {
  CircularLayout,
  ConcentricLayout,
  ConstrainedDagLayout,
  ForceLayout,
  GridLayout,
  HierarchicalLayout,
  isSameLayoutConfiguration,
  RadialLayout,
  TreeLayout,
  type GraphLayout
} from '@graphspotlight/layouts'

// Your own layout is compared by its key. Without a key it always runs again.
const createRowLayout = (gap: number): GraphLayout => ({
  name: 'row',
  configurationKey: String(gap),
  run: ({ nodes }) => ({
    positions: nodes.map(({ id, key }, index) => ({
      id,
      key,
      position: { x: index * gap, y: 0 }
    })),
    bounds: null
  })
})

/** The options that decide whether a layout counts as changed. */
const options = {
  circular: () => new CircularLayout({ radius: 80 }).configurationKey,
  concentric: () => new ConcentricLayout().configurationKey,
  dag: () => new ConstrainedDagLayout().configurationKey,
  force: () => new ForceLayout({ seed: 1 }).configurationKey,
  grid: () => new GridLayout({ columns: 3 }).configurationKey,
  hierarchical: () => new HierarchicalLayout().configurationKey,
  radial: () => new RadialLayout({ rootId: 'web' }).configurationKey,
  tree: () => new TreeLayout().configurationKey,
  row: () => createRowLayout(60).configurationKey
}

const comparisons: [string, GraphLayout, GraphLayout][] = [
  [
    'Grid with the same options',
    new GridLayout({ columns: 3 }),
    new GridLayout({ columns: 3 })
  ],
  [
    'Grid with 3 and 4 columns',
    new GridLayout({ columns: 3 }),
    new GridLayout({ columns: 4 })
  ],
  [
    'Force with a function',
    new ForceLayout({ accessors: { nodeMass: () => 1 } }),
    new ForceLayout({ accessors: { nodeMass: () => 1 } })
  ],
  ['Own layout with the same key', createRowLayout(60), createRowLayout(60)]
]

export function LayoutChanges() {
  const comparable = Object.values(options).filter((key) => key()).length
  return (
    <>
      <table>
        <thead>
          <tr>
            <th scope="col">Layout</th>
            <th scope="col">Runs again</th>
          </tr>
        </thead>
        <tbody>
          {comparisons.map(([name, first, second]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{isSameLayoutConfiguration(first, second) ? 'No' : 'Yes'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p role="status">
        {comparable} of {Object.keys(options).length} layouts here can be
        compared by their options.
      </p>
    </>
  )
}
