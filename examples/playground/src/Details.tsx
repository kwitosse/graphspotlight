import type { Selection } from './GraphStage'
import { Icon } from './Icon'
import type { Fields, Parsed } from './parse'

/** What the data says about the selected node or edge. */
export function Details({
  parsed,
  selection,
  onSelect
}: {
  parsed: Parsed
  selection: NonNullable<Selection>
  onSelect(selection: Selection): void
}) {
  const label = (id: string) =>
    parsed.nodes.find((node) => node.id === id)?.label ?? id
  const nodeButton = (id: string) => (
    <button type="button" onClick={() => onSelect({ type: 'node', id })}>
      {label(id)}
    </button>
  )
  let title: string
  let data: Fields
  let near: string[] = []
  if (selection.type === 'node') {
    const node = parsed.nodes.find(({ id }) => id === selection.id)
    if (!node) return null
    title = node.label
    data = node.label === node.id ? node.data : { id: node.id, ...node.data }
    near = [
      ...new Set(
        parsed.edges.flatMap(({ source, target }) =>
          source === node.id ? [target] : target === node.id ? [source] : []
        )
      )
    ]
  } else {
    const edge = parsed.edges.find(({ id }) => id === selection.id)
    if (!edge) return null
    title = edge.label ?? 'Edge'
    data = edge.data
    near = [edge.source, edge.target]
  }
  return (
    <section className="details" aria-label="Details">
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          className="button quiet icon"
          aria-label="Close details"
          onClick={() => onSelect(null)}
        >
          <Icon name="close" size={16} />
        </button>
      </header>
      {Object.keys(data).length > 0 && (
        <dl>
          {Object.entries(data).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {/^https?:\/\//.test(String(value)) ? (
                  <a href={String(value)} target="_blank" rel="noreferrer">
                    {String(value)}
                  </a>
                ) : (
                  String(value)
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {near.length > 0 && (
        <>
          <h3>{selection.type === 'node' ? 'Connected to' : 'Connects'}</h3>
          <ul>
            {near.slice(0, 12).map((id, index) => (
              <li key={index}>{nodeButton(id)}</li>
            ))}
            {near.length > 12 && <li>and {near.length - 12} more</li>}
          </ul>
        </>
      )}
    </section>
  )
}
