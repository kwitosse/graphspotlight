import json from './schema.json'

export interface Table {
  id: string
  schema: string
  name: string
  columns: { name: string; type: string; notNull: boolean }[]
  primaryKey: string[]
}

export interface ForeignKey {
  name: string
  from: string
  to: string
  columns: { from: string; to: string }[]
}

export const {
  tables,
  foreignKeys
}: { tables: Table[]; foreignKeys: ForeignKey[] } = json

export const pairs = (key: ForeignKey) =>
  key.columns.map(({ from, to }) => `${from} = ${to}`).join(', ')

export const graph = {
  nodes: tables.map((table) => ({
    id: table.id,
    label: table.name,
    data: table
  })),
  edges: foreignKeys.map((key) => ({
    // Two tables can use the same constraint name.
    id: `${key.from} ${key.name}`,
    source: key.from,
    target: key.to,
    directed: true,
    label: pairs(key),
    data: key
  }))
}
