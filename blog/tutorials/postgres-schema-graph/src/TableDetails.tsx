import { foreignKeys, pairs, tables } from './schema'

export function TableDetails(props: {
  id?: string
  onSelect: (id: string) => void
}) {
  const table = tables.find(({ id }) => id === props.id)
  if (!table)
    return <aside className="details">Select a table to see its keys.</aside>

  const keyList = (title: string, end: 'from' | 'to') => {
    const other = end === 'from' ? 'to' : 'from'
    const keys = foreignKeys.filter((key) => key[end] === table.id)
    return (
      <section className={end}>
        <h3>{`${title} (${keys.length})`}</h3>
        {keys.map((key) => (
          <p key={`${key.from} ${key.name}`}>
            <button onClick={() => props.onSelect(key[other])}>
              {key[other]}
            </button>
            <br />
            {pairs(key)}
          </p>
        ))}
      </section>
    )
  }

  return (
    <aside className="details" aria-live="polite">
      <h2>{table.id}</h2>
      {keyList('References', 'from')}
      {keyList('Referenced by', 'to')}
      <h3>{`Columns (${table.columns.length})`}</h3>
      {table.columns.map(({ name, type, notNull }) => (
        <p key={name}>
          <b>{name}</b> {type}
          {table.primaryKey.includes(name) && ', primary key'}
          {!notNull && ', can be null'}
        </p>
      ))}
    </aside>
  )
}
