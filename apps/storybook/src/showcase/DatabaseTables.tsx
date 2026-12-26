import { useMemo } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  createFieldCardVisual,
  createGradientEdgeVisual
} from '@graphspotlight/renderer'
import { useLook } from './look'

type Table = { color: string; fields: { name: string; value: string }[] }

// A phone shows the tables below each other.
const upright = window.innerWidth < 600
const table = (
  id: string,
  x: number,
  y: number,
  color: string,
  ...columns: string[]
) => {
  const fields = columns.map((column) => {
    const [name = '', value = ''] = column.split(' ')
    return { name, value }
  })
  return {
    id,
    position: upright ? { x: y * 1.3, y: x * 0.8 } : { x, y },
    data: { color, fields },
    // The header and the lower edge need one and a half rows.
    attributes: {
      'graphora:nodeSize': { width: 170, height: 24 * (fields.length + 1.5) }
    }
  }
}
const graph = {
  nodes: [
    table('readers', 0, -85, '#3f63f2', 'id uuid', 'name text', 'email text'),
    table('branches', 0, 95, '#0a9482', 'id uuid', 'city text'),
    table(
      'loans',
      290,
      0,
      '#d6458c',
      'id uuid',
      'reader_id uuid',
      'copy_id uuid',
      'due_on date'
    ),
    table(
      'copies',
      580,
      85,
      '#b07a00',
      'id uuid',
      'book_id uuid',
      'branch_id uuid'
    ),
    table('books', 580, -95, '#7a5ae0', 'id uuid', 'title text', 'year int')
  ],
  edges: [
    ['loans', 'readers'],
    ['loans', 'copies'],
    ['copies', 'books'],
    ['copies', 'branches']
  ].map(([source, target]) => ({
    id: `${source} to ${target}`,
    source: source!,
    target: target!
  }))
}
const colorOf = (node: { data?: Table } | undefined) =>
  node?.data?.color ?? '#68778f'
const visuals = {
  node: () => tableCard,
  edge: () => reference
}
const tableCard = createFieldCardVisual<Table>({
  title: ({ id }) => String(id),
  fields: ({ data }) => data?.fields ?? [],
  color: colorOf
})
const reference = createGradientEdgeVisual<Table>({
  from: colorOf,
  to: colorOf,
  width: 2.5
})
const fit = { padding: 24, extent: 'rendered' } as const

export function DatabaseTables() {
  const look = useLook()
  const theme = useMemo(
    () => ({
      ...look.theme,
      node: { ...look.theme.node, shape: 'rounded-rect' as const }
    }),
    [look]
  )
  return (
    <Graph
      className="surface"
      ariaLabel="Tables of a library database"
      graph={graph}
      theme={theme}
      interactionStyles={look.interactionStyles}
      visuals={visuals}
      fitToViewOnLayout={fit}
    />
  )
}
