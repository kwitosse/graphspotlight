import { useEffect, useId, useRef, useState } from 'react'
import { reconcileGraph, type GraphId } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { Chrome, Source } from './Chrome'
import { createGroupAssignmentExample } from './recipes/group-selection'
import source from './recipes/group-selection?raw'

export default {
  title: 'Groups/Membership',
  id: 'group-selection',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

type Demo = ReturnType<typeof createGroupAssignmentExample>
type Preview = Extract<
  ReturnType<Demo['assignment']['propose']>,
  { status: 'preview' }
>['preview']

export const AssignSelection = {
  name: 'Assign selected nodes to a group',
  render: function AssignSelection() {
    const [demo, setDemo] = useState<Demo>()
    const [, refresh] = useState(0)
    const [target, setTarget] = useState('billing')
    const [hidden, setHidden] = useState(false)
    const [preview, setPreview] = useState<Preview | null>(null)
    const [message, setMessage] = useState('Choose nodes, then prepare a move.')
    const previewButton = useRef<HTMLButtonElement>(null)
    const targetId = useId()

    useEffect(() => {
      const example = createGroupAssignmentExample()
      setDemo(example)
      return () => example.assignment.dispose()
    }, [])

    if (!demo) return null
    const { store, assignment } = demo
    const snapshot = store.snapshot()
    const history = assignment.getHistory()
    const selection = assignment.selection()
    const nodes = snapshot.nodes.filter(({ id }) => !hidden || id !== 'cache')
    const visible = new Set(nodes.map(({ key }) => key))
    const graph = {
      nodes: nodes.map(({ id, label, position }) => ({
        id,
        label,
        ...(position && { position })
      })),
      edges: snapshot.edges.filter(
        ({ sourceKey, targetKey }) =>
          visible.has(sourceKey) && visible.has(targetKey)
      )
    }
    const label = (id: GraphId | null) =>
      id === null ? 'Ungrouped' : (store.getNode(id)?.label ?? String(id))

    function run(action: () => string) {
      try {
        setMessage(action())
      } catch {
        setMessage(
          'The store reported an error. Review the current graph and history.'
        )
      } finally {
        refresh((version) => version + 1)
      }
    }

    function cancel() {
      assignment.cancel()
      setPreview(null)
      setMessage('Preview discarded.')
      previewButton.current?.focus()
    }

    return (
      <Chrome>
        <h1>Assign selected nodes to a group</h1>
        <p>
          Select services or groups by name. Review each membership change
          before confirming. The drawing keeps its positions and connections.
        </p>
        <section
          aria-label="Group assignment"
          onKeyDown={(event) => {
            if (event.key === 'Escape' && preview) {
              event.preventDefault()
              cancel()
            }
          }}
        >
          <Graph
            graph={graph}
            graphUpdatePolicy="preserve"
            interactive={false}
            selection={{ selectedNodeIds: selection.visible }}
            defaultViewport={{ zoom: 0.78 }}
            ariaLabel="Source diagram"
            style={{ height: 196, borderRadius: 8, overflow: 'hidden' }}
          />
          <table style={{ width: '100%', textAlign: 'left' }}>
            <caption>Current memberships</caption>
            <thead>
              <tr>
                <th scope="col">Selected item</th>
                <th scope="col">Current group</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map(({ id, attributes }) => (
                <tr key={id}>
                  <th scope="row">
                    <label>
                      <input
                        type="checkbox"
                        aria-label={'Select ' + label(id)}
                        checked={selection.source.includes(id)}
                        onChange={(event) => {
                          const result = assignment.select(
                            event.currentTarget.checked
                              ? [...selection.source, id]
                              : selection.source.filter((item) => item !== id)
                          )
                          setPreview(null)
                          setMessage(
                            result.status === 'invalid'
                              ? result.message
                              : 'Choose nodes, then prepare a move.'
                          )
                          if (result.status === 'invalid')
                            previewButton.current?.focus()
                          refresh((version) => version + 1)
                        }}
                      />{' '}
                      {label(id)}
                    </label>
                  </th>
                  <td>
                    {label(
                      attributes.parent === undefined
                        ? null
                        : String(attributes.parent)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {selection.visible.length} visible of {selection.source.length}{' '}
            selected.
          </p>
          <div className="catalog-controls">
            <label htmlFor={targetId}>Destination group</label>
            <select
              id={targetId}
              value={target}
              onChange={(event) => {
                setTarget(event.currentTarget.value)
                assignment.cancel()
                setPreview(null)
              }}
            >
              {nodes
                .filter(({ attributes }) => attributes.group === true)
                .map(({ id, attributes }) => (
                  <option key={id} value={id}>
                    {label(id)}
                    {attributes.locked === true ? ' (locked)' : ''}
                  </option>
                ))}
            </select>
            <button
              ref={previewButton}
              type="button"
              onClick={() =>
                run(() => {
                  const result = assignment.propose(target)
                  setPreview(
                    result.status === 'preview' ? result.preview : null
                  )
                  return result.status === 'preview'
                    ? 'Review the proposed memberships.'
                    : result.message
                })
              }
            >
              Preview group move
            </button>
          </div>
          {preview && (
            <ul aria-label="Proposed memberships">
              {preview.moves.map(({ id, from }) => (
                <li key={id}>
                  {label(id)} (ID {id}): {label(from)} → {label(preview.target)}
                </li>
              ))}
            </ul>
          )}
          <div className="catalog-controls">
            <button
              type="button"
              disabled={!preview}
              onClick={() => {
                setPreview(null)
                run(() => {
                  const result = assignment.confirm()
                  return result.status === 'applied'
                    ? 'Group move recorded.'
                    : result.message
                })
                previewButton.current?.focus()
              }}
            >
              Confirm group move
            </button>
            <button type="button" disabled={!preview} onClick={cancel}>
              Cancel preview
            </button>
            <button
              type="button"
              disabled={!history.canUndo}
              onClick={() =>
                run(() => {
                  setPreview(null)
                  const result = assignment.undo()
                  return result.ok ? 'Group move undone.' : result.message
                })
              }
            >
              Undo group move
            </button>
            <button
              type="button"
              disabled={!history.canRedo}
              onClick={() =>
                run(() => {
                  setPreview(null)
                  const result = assignment.redo()
                  return result.ok ? 'Group move redone.' : result.message
                })
              }
            >
              Redo group move
            </button>
          </div>
          <p role="status">{message}</p>
        </section>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={hidden}
              onChange={(event) => {
                setHidden(event.currentTarget.checked)
                assignment.setHidden(
                  event.currentTarget.checked ? ['cache'] : []
                )
                setMessage(
                  'Visibility changed. The original selection is retained.'
                )
              }}
            />{' '}
            Hide Cache in this view
          </label>
          <button
            type="button"
            onClick={() =>
              run(() => {
                reconcileGraph(
                  store,
                  { nodes: [{ id: 'audit', label: 'Audit (host update)' }] },
                  { mode: 'upsert' }
                )
                return 'The host updated Audit.'
              })
            }
          >
            Rename Audit from host
          </button>
        </div>
        <Source source={source} />
      </Chrome>
    )
  }
}
